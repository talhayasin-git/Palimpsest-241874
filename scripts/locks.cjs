const { Client } = require("pg"),
  assert = require("node:assert/strict");
async function run() {
  const a = new Client({ connectionString: process.env.DATABASE_URL }),
    b = new Client({ connectionString: process.env.DATABASE_URL });
  await Promise.all([a.connect(), b.connect()]);
  const lock = (client, id) =>
    client.query("select pg_advisory_xact_lock(hashtext($1))", [id]);
  try {
    await a.query("BEGIN");
    await lock(a, "new-folio");
    await b.query("BEGIN");
    await b.query("SET LOCAL lock_timeout='300ms'");
    const t = performance.now();
    await lock(b, "different-folio");
    const otherMs = performance.now() - t;
    const start = performance.now();
    let code;
    try {
      await lock(b, "new-folio");
    } catch (e) {
      code = e.code;
    }
    const blockedMs = performance.now() - start;
    assert.equal(code, "55P03");
    await b.query("ROLLBACK");
    await a.query("COMMIT");
    await lock(b, "new-folio");
    let protection;
    try {
      await b.query(
        "UPDATE decision SET actor=actor WHERE seq=(SELECT min(seq) FROM decision)",
      );
    } catch (e) {
      protection = e.message;
    }
    assert.equal(protection, "Archive evidence is append only");
    console.log(
      JSON.stringify(
        {
          backendPids: [a.processID, b.processID],
          otherMs,
          blockedMs,
          code,
          reacquired: true,
          protection,
        },
        null,
        2,
      ),
    );
  } finally {
    await a.end();
    await b.end();
  }
}
run();
