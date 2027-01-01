const assert = require("node:assert/strict");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
async function request(path, token, body) {
  const r = await fetch(base + "/" + path, {
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
  });
  const v = await r.json();
  if (!r.ok) throw Error(JSON.stringify(v));
  return v;
}
async function login(name) {
  return (
    await request("login", "", {
      name,
      password:
        process.env[name.toUpperCase() + "_PASSWORD"] || name + "-local",
    })
  ).token;
}
async function field(actions, id) {
  const tokens = {
    curator: await login("curator"),
    examiner: await login("examiner"),
    historian: await login("historian"),
  };
  const path = "api/folio/" + id;
  let s = await request(path, tokens.curator);
  if (s.version !== 0) throw Error("Choose an unopened folio");
  for (const cmd of actions) {
    const role =
      cmd.action === "record" || cmd.action === "revise"
        ? "examiner"
        : cmd.action === "publish"
          ? "historian"
          : "curator";
    s = await request(path, tokens[role], {
      ...cmd,
      key: crypto.randomUUID(),
      version: s.version,
    });
  }
  const rows = await request(path + "/events", tokens.historian);
  assert.equal(rows.length, s.version);
  console.log(id, s.phase, rows.length);
  return request(path + "/export", tokens.historian);
}
module.exports = { request, login, field };
if (require.main === module)
  field(require("../data/hearing.json"), "folio-" + Date.now());
