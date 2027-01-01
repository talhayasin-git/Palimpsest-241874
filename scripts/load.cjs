const os = require("node:os");
const fs = require("node:fs");
const crypto = require("node:crypto");

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const seed = Number(process.env.LOAD_SEED || 202701);
let rngState = seed;
const rand = () => (rngState = (rngState * 16807) % 2147483647) / 2147483647;

async function http(path, token, body) {
  const t0 = performance.now();
  const res = await fetch(`${base}/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  const elapsed = performance.now() - t0;
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return {
    ok: res.ok,
    status: res.status,
    requestId: res.headers.get("X-Request-Id"),
    elapsed,
    node: res.headers.get("X-Node") || "unknown",
    cache: res.headers.get("X-Cache") || "none",
    data,
  };
}

async function login(name) {
  const password =
    process.env[`${name.toUpperCase()}_PASSWORD`] || `${name}-local`;
  const r = await http("login", "", { name, password });
  if (!r.ok) throw new Error(`Login failed for ${name}: ${r.status}`);
  return r.data.token;
}

const pct = (sorted, p) =>
  sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] : null;

async function run() {
  const [curator, historian] = await Promise.all([
    login("curator"),
    login("historian"),
  ]);

  const totalOps = Number(process.env.LOAD_OPS || 1000);
  const concurrency = Number(process.env.LOAD_CONCURRENCY || 20);
  const writeCount = Number(process.env.LOAD_WRITES || 100);
  const warmupCount = 100;

  // Warmup: 100 reads
  for (let i = 0; i < warmupCount; i++) {
    if (!(await http("api/folio/citadel", historian)).ok)
      throw Error("Warmup failed");
  }

  // Build deterministic operation queue
  const queue = [];
  const runId = Date.now().toString(36);
  for (let i = 0; i < writeCount; i++) {
    queue.push({
      type: "open",
      folio: `load-${runId}-${i}`,
      key: crypto.randomUUID(),
    });
  }
  for (let i = writeCount; i < totalOps; i++) {
    const target =
      rand() < 0.7
        ? "citadel"
        : `load-${runId}-${Math.floor(rand() * Math.max(1, writeCount))}`;
    queue.push({ type: "read", folio: target });
  }
  // Fisher-Yates shuffle with deterministic seed
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }

  const readTimes = [];
  const writeTimes = [];
  const nodes = {};
  const cacheStats = {};
  const acceptedKeys = [];
  const raw = [];
  const startTime = new Date().toISOString();
  let unexpectedErrors = 0;
  let conflicts = 0;
  let cursor = 0;
  const startedAt = performance.now();

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < queue.length) {
        const index = cursor++;
        const op = queue[index];
        const at = new Date().toISOString();
        if (index === 200 && process.env.INTERRUPT_MARKER)
          fs.writeFileSync(process.env.INTERRUPT_MARKER, at);
        try {
          let r;
          if (op.type === "open") {
            r = await http(`api/folio/${op.folio}`, curator, {
              action: "open",
              version: 0,
              key: op.key,
            });
            if (r.ok) {
              writeTimes.push(r.elapsed);
              acceptedKeys.push({ folio: op.folio, key: op.key });
            } else if (r.status === 409) {
              conflicts++;
            } else {
              unexpectedErrors++;
            }
          } else {
            r = await http(`api/folio/${op.folio}`, historian);
            if (r.ok) readTimes.push(r.elapsed);
            else unexpectedErrors++;
            cacheStats[r.cache] = (cacheStats[r.cache] || 0) + 1;
          }
          raw.push({
            ...op,
            index,
            at,
            requestId: r.requestId,
            status: r.status,
            elapsed: r.elapsed,
            node: r.node,
            cache: r.cache,
            version: r.data?.version,
          });
          nodes[r.node] = (nodes[r.node] || 0) + 1;
        } catch (err) {
          raw.push({ ...op, index, at, status: 0, error: err.name });
          unexpectedErrors++;
        }
      }
    }),
  );

  const wallMs = performance.now() - startedAt;
  readTimes.sort((a, b) => a - b);
  writeTimes.sort((a, b) => a - b);

  const finishTime = new Date().toISOString();
  const reconciliation = [];
  for (const op of queue.filter((x) => x.type === "open")) {
    const history = await http("api/folio/" + op.folio + "/events", historian);
    if (!history.ok) throw Error("Cannot verify " + op.folio);
    const matches = history.data.filter((e) => e.key === op.key);
    reconciliation.push({
      ...op,
      ack: acceptedKeys.some((k) => k.key === op.key),
      matches: matches.length,
      requestId: matches[0]?.requestId,
    });
  }
  const summary = {
    startTime,
    finishTime,
    timeouts: raw.filter((x) => x.error === "TimeoutError").length,
    networkErrors: raw.filter((x) => !x.status && x.error !== "TimeoutError")
      .length,
    httpErrors: raw.filter((x) => x.status >= 400).length,
    verified: reconciliation.filter((x) => x.matches === 1).length,
    mismatches: reconciliation.filter((x) => x.matches !== Number(x.ack)),
    seed,
    base,
    hardware: {
      cpus: os.cpus().length,
      model: os.cpus()[0]?.model,
      memGB: Number((os.totalmem() / 1e9).toFixed(1)),
      platform: os.platform(),
    },
    operations: totalOps,
    concurrency,
    warmupReads: warmupCount,
    wallMs: Number(wallMs.toFixed(1)),
    throughputOpsPerSec: Number(((totalOps * 1000) / wallMs).toFixed(1)),
    reads: {
      ok: readTimes.length,
      p50ms: Number((pct(readTimes, 0.5) ?? 0).toFixed(2)),
      p95ms: Number((pct(readTimes, 0.95) ?? 0).toFixed(2)),
    },
    writes: {
      ok: writeTimes.length,
      p50ms: Number((pct(writeTimes, 0.5) ?? 0).toFixed(2)),
      p95ms: Number((pct(writeTimes, 0.95) ?? 0).toFixed(2)),
    },
    conflicts,
    unexpectedErrors,
    errorRate: Number((unexpectedErrors / totalOps).toFixed(4)),
    nodes,
    cacheStats,
    acceptedKeyCount: acceptedKeys.length,
  };

  fs.mkdirSync("exports", { recursive: true });
  fs.writeFileSync(
    process.env.LOAD_OUT || "exports/load-result.json",
    JSON.stringify({ ...summary, raw, reconciliation }, null, 2) + "\n",
  );
  console.log(JSON.stringify(summary, null, 2));
  if (
    (summary.mismatches.length ||
      conflicts ||
      unexpectedErrors / totalOps >= 0.01 ||
      summary.reads.p95ms >= 500) &&
    !process.env.ALLOW_ERRORS
  ) {
    process.exitCode = 1;
  }
}

run();
