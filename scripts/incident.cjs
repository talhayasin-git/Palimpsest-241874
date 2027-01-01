// Run only on the isolated exercise project.
const { spawn, execFileSync } = require("node:child_process"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const { login, request } = require("./rehearsal.cjs");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], {
    encoding: "utf8",
    timeout: 60000,
  });
const base = process.env.BASE_URL || "http://127.0.0.1:8080";
const alerts = async () =>
  (
    await (
      await fetch(
        "http://127.0.0.1:" +
          (process.env.PROM_PORT || 9090) +
          "/api/v1/alerts",
      )
    ).json()
  ).data.alerts;
const report = {};
const save = () =>
  fs.writeFileSync("evidence/incident.json", JSON.stringify(report, null, 2));
async function run() {
  assert.ok(
    process.env.COMPOSE_PROJECT_NAME?.startsWith("pal241874"),
    "Set isolated project name",
  );
  fs.mkdirSync("evidence", { recursive: true });
  fs.mkdirSync("exports", { recursive: true });
  const token = await login("historian");
  const path =
    "/api/folio/" +
    (process.env.PUBLICATION || "flood-hearing-241874") +
    "?at=7";
  async function read() {
    const r = await fetch(base + path, {
      headers: { Authorization: "Bearer " + token },
    });
    const s = await r.json();
    assert.equal(s.phase, "Published");
    assert.equal(s.version, 7);
    return {
      at: now(),
      folio: s.folio,
      node: r.headers.get("x-node"),
      request: r.headers.get("x-request-id"),
      version: s.version,
      verdict: s.finding.verdict,
      cache: r.headers.get("x-cache"),
    };
  }
  report.before = [];
  for (let i = 0; i < 4; i++) report.before.push(await read());
  assert.equal(new Set(report.before.map((r) => r.node)).size, 2);
  const file = "exports/break-" + Date.now();
  const child = spawn(process.execPath, ["scripts/load.cjs"], {
    stdio: "inherit",
    env: {
      ...process.env,
      LOAD_OUT: "evidence/interrupted.json",
      ALLOW_ERRORS: "1",
      INTERRUPT_MARKER: file,
    },
  });
  const done = new Promise((r) => child.once("exit", r));
  while (!fs.existsSync(file)) {
    if (child.exitCode !== null) throw Error("workload stopped");
    await pause(10);
  }
  report.initiated = now();
  try {
    compose("stop", "-t", "0", "west");
    report.stopped = now();
    report.survivor = await read();
    save();
    assert.equal(await done, 0);
    for (let i = 0; i < 20; i++) {
      report.alerts = await alerts();
      if (
        report.alerts.some(
          (a) =>
            a.labels.alertname === "PalimpsestLossOfRedundancy" &&
            a.state === "firing",
        )
      )
        break;
      await pause(2000);
    }
    report.checked = now();
    save();
  } finally {
    compose("start", "west");
    report.restart = now();
  }
  report.after = [];
  for (let i = 0; i < 32; i++) {
    await pause(500);
    let x = await read();
    report.after.push(x);
    if (x.node === "west") {
      report.restored = x.at;
      break;
    }
  }
  assert.ok(report.restored);
  report.lossMs = Date.parse(report.restored) - Date.parse(report.stopped);
  await pause(11000);
  report.recoveryAlerts = await alerts();
  save();
  try {
    compose("stop", "cache");
    await pause(1000);
    report.noCache = await read();
    const key = "fallback-" + Date.now();
    const actor = await login("curator");
    const s = await request("api/folio/" + key, actor, {
      key,
      version: 0,
      action: "open",
    });
    report.cacheOfflineWrite = { key, version: s.version, phase: s.phase };
    assert.equal(s.version, 1);
  } finally {
    compose("start", "cache");
    save();
  }
  console.log("Recovery", report.restored, report.lossMs);
}
run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
