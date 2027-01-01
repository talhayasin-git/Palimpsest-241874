const test = require("node:test"),
  assert = require("node:assert/strict");
const { independent } = require("../scripts/verify.cjs");
const {
  collection,
  validateCollection,
  enumerateWorlds,
  recommend,
} = require("../dist/evidence");
const { opening, view, decide } = require("../dist/folio");
const { experiment } = require("../scripts/policy-check.cjs");
test("all first actions against independently generated physical arrangements", () =>
  experiment(2));
test("full cheapest rule includes greedy continuation", () =>
  assert.equal(recommend(opening()).cheapestBaseline.worst, 36));
test("pending already owns both patches and planning pauses", () => {
  let s = decide(opening(), { action: "open", version: 0 }, "curator");
  s = decide(s, { action: "authorise", test: "T4", version: 1 }, "curator");
  assert.deepEqual(view(s).consumedPatches, ["N1", "O1"]);
  assert.equal(recommend(s).suspended, true);
});
for (const change of [
  (c) => (c.fragments[0].level = 26),
  (c) => (c.cards[0].a = "missing"),
  (c) => (c.tests[0].patches = [""]),
  (c) => (c.fragments[1].turn = "yes"),
])
  test("bad input " + change, () => {
    const c = structuredClone(collection);
    change(c);
    assert.throws(() => validateCollection(c));
  });
for (const seed of [241874, 202701, 471, 2026, 901]) {
  test("independent physical keys and claims seed " + seed, () => {
    let x = seed;
    const random = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const c = structuredClone(collection);
    c.length = 4;
    c.fragments = c.fragments.filter((f) => "ABQWNIGH".includes(f.id));
    for (const f of c.fragments) {
      const k = "ABQWNIGH".indexOf(f.id) >> 1;
      f.slots = [k];
      f.marks = ["^?", "??", "??", "?$"][k];
      f.turn = k > 0 && k < 3 && random() < 0.6;
    }
    c.cards = ["upper", "same", "before", "turned"].map((kind, i) => ({
      kind,
      a: "N",
      b: "G",
      box: "box" + (i % 2),
      yes: random() > 0.5,
    }));
    c.tests = [{ ...c.cards[2], id: "T", patches: ["p"], cost: 1 }];
    c.allowance = 1;
    const actual = enumerateWorlds(validateCollection(c)).map(
      ({ key, denied, answers }) => ({ key, denied, answers }),
    );
    const order = (a, b) => (a.key < b.key ? -1 : 1);
    assert.deepEqual(actual.sort(order), independent(c).sort(order));
  });
}
