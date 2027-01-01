const { test } = require("node:test");
const assert = require("node:assert/strict");
const { opening, decide } = require("../dist/folio");
const {
  collection,
  join,
  probability,
  analyse,
  remaining,
  inspect,
} = require("../dist/evidence");
test("edge", () => assert.ok(join("x", "x")));
test("different colours", () => assert.equal(join("z", "x"), false));
test("unknown", () => assert.ok(join("?", "a")));
test("range", () => {
  const p = probability({ ink: 45, fibres: 70, gap: 8 });
  assert.ok(p > 0 && p < 1);
});
test("opening account", () =>
  assert.equal(opening().budget, collection.budget));
test("start", () =>
  assert.equal(
    decide(opening(), { version: 0, action: "open" }, "curator").phase,
    "Study",
  ));
test("inspection catalogue", () => assert.ok(remaining(opening()).length > 0));
test("inspect", () => {
  const f = analyse([]);
  assert.ok(inspect(f.candidates[0].key, []));
});
