const { login, request } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
async function run() {
  const original = JSON.parse(
    fs.readFileSync("evidence/flood-hearing-241874.json"),
  );
  const health = await request("health", "");
  const h = await login("historian");
  const copy = await request("api/folio/" + original.folio + "/export", h);
  assert.deepEqual(copy.events, original.events);
  assert.deepEqual(copy.latest, original.latest);
  assert.equal(
    health.release,
    process.env.EXPECTED_RELEASE || original.events[0].release,
  );
  fs.writeFileSync("exports/restored.json", JSON.stringify(copy));
  console.log(
    JSON.stringify({
      at: new Date(),
      health,
      phase: copy.latest.phase,
      events: copy.events.length,
      identical: true,
    }),
  );
}
run();
