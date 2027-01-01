const assert = require("node:assert/strict"),
  fs = require("node:fs");
const { login } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const results = [];
async function run() {
  const c = await login("curator"),
    x = await login("examiner"),
    h = await login("historian");
  const id = "race-" + Date.now();
  async function call(label, token, body, expected, suffix = "") {
    const t = performance.now();
    const r = await fetch(base + "/api/folio/" + id + suffix, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: body && JSON.stringify(body),
    });
    const state = await r.json();
    results.push({
      label,
      status: r.status,
      ms: performance.now() - t,
      version: state.version,
      node: r.headers.get("x-node"),
      cache: r.headers.get("x-cache"),
      request: r.headers.get("x-request-id"),
    });
    if (expected)
      assert.equal(
        r.status,
        expected,
        label + " " + JSON.stringify(state.message),
      );
    return { state, status: r.status, cache: r.headers.get("x-cache") };
  }
  const open = { key: "open", version: 0, action: "open" };
  await call("unauthenticated", "", null, 401);
  await call("forbidden", x, open, 403);
  await call("extra field", c, { ...open, fee: 1 }, 400);
  await call("irrelevant answer", c, { ...open, answer: "yes" }, 400);
  await call("invalid version", c, null, 400, "?at=-1");
  await call("future", c, null, 400, "?at=1");
  const cold = await call("cold", c, null, 200),
    warm = await call("warm", h, null, 200);
  assert.equal(warm.state.version, 0);
  if (process.env.REQUIRE_REDIS) {
    assert.equal(cold.cache, "miss");
    assert.equal(warm.cache, "hit");
  }
  const racers = [open, { ...open, key: "rival" }];
  const replies = await Promise.all(
    racers.map((b) => call("first write race", c, b)),
  );
  assert.deepEqual(replies.map((x) => x.status).sort(), [201, 409]);
  const winner = racers[replies.findIndex((x) => x.status === 201)];
  const after = await call("after commit", h, null, 200);
  assert.equal(after.state.version, 1);
  if (process.env.REQUIRE_REDIS) assert.equal(after.cache, "miss");
  const pending = await call(
    "authorise",
    c,
    { key: "a", action: "authorise", test: "T4", version: 1 },
    201,
  );
  assert.deepEqual(pending.state.consumedPatches, ["N1", "O1"]);
  assert.deepEqual(pending.state.available, []);
  assert.equal(
    (await call("lost response retry", c, winner, 201)).state.version,
    1,
  );
  await call("wrong payload", c, { ...winner, action: "submit" }, 409);
  const record = {
    key: "record",
    action: "record",
    test: "T4",
    answer: "yes",
    version: 2,
  };
  await call("wrong actor", h, record, 403);
  await call("record", x, record, 201);
  await call("changed evidence", x, { ...record, answer: "no" }, 409);
  let snapshot = await call("frozen", h, null, 200, "?at=1");
  assert.equal(snapshot.state.version, 1);
  assert.equal((await call("live", x, null, 200)).state.version, 3);
  const exp = (await call("portable history", h, null, 200, "/export?at=2"))
    .state;
  assert.equal(exp.events.length, 2);
  assert.equal(exp.latest.phase, "Pending");
  const events = (await call("atomic journal", c, null, 200, "/events")).state;
  assert.equal(events.length, 3);
  assert.equal(
    events[0].requestId,
    results.find((x) => x.label === "first write race" && x.status === 201)
      .request,
  );
  const f = after.state.finding,
    checked = (
      await call(
        "API seam consistency",
        x,
        { key: f.candidates[0].key, at: 1 },
        201,
        "/check",
      )
    ).state;
  const m = require("../data/model.json");
  for (const seam of checked.seams) {
    const [a, b, d, e] = m.w;
    assert.ok(
      Math.abs(
        1 /
          (1 +
            Math.exp(
              -(
                a +
                (b * seam.ink) / 100 +
                (d * seam.fibres) / 100 +
                (e * seam.gap) / 25
              ),
            )) -
          seam.p,
      ) < 1e-12,
    );
  }
  assert.equal(f.verdict, "Disputed");
  assert.equal(f.total, 32);
  fs.mkdirSync("exports", { recursive: true });
  fs.writeFileSync(
    "exports/integration.json",
    JSON.stringify({ id, results, events }, null, 2),
  );
  console.log("Verified", results.length, "requests", id);
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
