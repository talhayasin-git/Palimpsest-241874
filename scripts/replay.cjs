const fs = require("node:fs");
const assert = require("node:assert/strict");
const { opening, view, decide } = require("../dist/folio");

const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const events = Array.isArray(raw) ? raw : raw.events;
const folioId = Array.isArray(raw)
  ? "replayed-folio"
  : raw.folio || "replayed-folio";
const at = Number(process.argv[3] ?? events.length);
if (!Number.isInteger(at) || at < 0 || at > events.length) {
  throw new Error(
    `Unknown decision version: ${at} (events: 0..${events.length})`,
  );
}

let state = opening();
let divergence = null;
for (const e of events.slice(0, at)) {
  if (e.version !== state.version + 1) {
    divergence = {
      version: e.version,
      reason: `Expected version ${state.version + 1}, got ${e.version}`,
    };
    break;
  }
  state = decide(state, e.command, e.actor);
  if (e.snapshot) {
    try {
      assert.deepEqual(state, e.snapshot);
    } catch (err) {
      divergence = {
        version: e.version,
        reason: `State snapshot mismatch: ${err.message}`,
      };
      break;
    }
  }
}

const result = view(state, folioId);
if (!Array.isArray(raw) && raw.latest && at === events.length && !divergence) {
  try {
    assert.equal(result.version, raw.latest.version);
    assert.equal(result.phase, raw.latest.phase);
    assert.equal(result.budget, raw.latest.budget);
    assert.equal(result.finding.verdict, raw.latest.finding.verdict);
    assert.equal(result.finding.total, raw.latest.finding.total);
  } catch (err) {
    divergence = {
      version: at,
      reason: `Export latest mismatch: ${err.message}`,
    };
  }
}

console.log(
  JSON.stringify(
    {
      folio: folioId,
      replayedToVersion: at,
      agreed: divergence === null,
      divergence,
      state: result,
    },
    null,
    2,
  ),
);
if (divergence) process.exitCode = 1;
