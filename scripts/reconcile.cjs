const { login } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const workload = JSON.parse(
  fs.readFileSync(process.argv[2] || "evidence/interrupted.json"),
);
async function run() {
  const token = await login("curator");
  const repairs = [];
  for (const row of workload.reconciliation.filter((r) => !r.ack)) {
    const url =
      (process.env.BASE_URL || workload.base) + "/api/folio/" + row.folio;
    const headers = {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    };
    const r = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ key: row.key, version: 0, action: "open" }),
    });
    assert.ok(r.ok);
    const replayed = r.headers.get("X-Idempotent-Replay") === "true";
    const events = await (await fetch(url + "/events", { headers })).json();
    assert.equal(events.length, 1);
    assert.equal(events[0].key, row.key);
    repairs.push({
      ...row,
      replayed,
      request: r.headers.get("X-Request-Id"),
      journal: events[0],
    });
  }
  fs.writeFileSync(
    "evidence/reconciled.json",
    JSON.stringify(
      {
        acked: workload.acceptedKeyCount,
        repairs,
        verifiedAfterRetry: workload.acceptedKeyCount + repairs.length,
      },
      null,
      2,
    ),
  );
}
run();
