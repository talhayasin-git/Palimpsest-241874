const { independent } = require("./verify.cjs");
const { collection, recommend } = require("../dist/evidence");
const assert = require("node:assert/strict");
function compare(a, b) {
  if (a.worst !== b.worst) return a.worst - b.worst;
  for (const k of ["expected", "expectedCost"])
    if (Math.abs(a[k] - b[k]) > 1e-9) return a[k] - b[k];
  return a.id === "STOP" ? -1 : b.id === "STOP" ? 1 : a.id < b.id ? -1 : 1;
}
function experiment(budget = 2) {
  const seen = new Set();
  let visited = 0;
  function branch(worlds, left, cash, blank) {
    visited++;
    seen.add(
      JSON.stringify([
        worlds.map((x) => x.key),
        left.map((x) => x.id),
        cash,
        blank,
      ]),
    );
    const d = worlds.filter((w) => w.denied).length;
    const pairs = d * (worlds.length - d);
    const opts = [
      { id: "STOP", worst: pairs, expected: pairs, expectedCost: 0 },
    ];
    if (pairs)
      for (const test of left) {
        if (test.cost > cash) continue;
        const next = left.filter(
          (x) => !x.patches.some((p) => test.patches.includes(p)),
        );
        const option = {
          id: test.id,
          worst: 0,
          expected: 0,
          expectedCost: test.cost,
        };
        for (const a of blank ? ["yes", "no", "blank"] : ["yes", "no"]) {
          const group = worlds.filter(
            (w) => a === "blank" || w.answers[test.id] === a,
          );
          if (!group.length) continue;
          const p =
            a === "blank"
              ? 0.2
              : ((blank ? 0.8 : 1) * group.length) / worlds.length;
          const sub = branch(
            group,
            next,
            cash - test.cost,
            blank && a !== "blank",
          )[0];
          option.worst = Math.max(option.worst, sub.worst);
          option.expected += p * sub.expected;
          option.expectedCost += p * sub.expectedCost;
        }
        opts.push(option);
      }
    return opts.sort(compare);
  }
  const pool = independent(collection);
  const start = performance.now();
  const tree = branch(
    pool,
    collection.tests.filter((t) => t.cost <= budget),
    budget,
    true,
  );
  const elapsed = performance.now() - start;
  const plan = recommend({ budget, readings: [] });
  assert.equal(plan.recommended, tree[0].id);
  assert.equal(plan.choices.length, tree.length);
  const decisions = tree.map((x) => {
    const { id, worst, expected, expectedCost } = plan.choices.find(
      (y) => x.id === y.id,
    );
    assert.equal(worst, x.worst);
    for (const k of ["expected", "expectedCost"])
      assert.ok(Math.abs(x[k] - { expected, expectedCost }[k]) <= 1e-9);
    return { reference: x, service: { id, worst, expected, expectedCost } };
  });
  return {
    budget,
    visited,
    distinct: seen.size,
    elapsed,
    dpStates: plan.states,
    dpMs: plan.runtimeMs,
    decisions,
  };
}
module.exports = { experiment };
if (require.main === module)
  console.log(
    JSON.stringify(experiment(Number(process.argv[2] || 2)), null, 2),
  );
