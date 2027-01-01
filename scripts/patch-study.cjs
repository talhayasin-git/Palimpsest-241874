// Independent process, no persisted folio. The question and answer sets stay fixed.
const { collection, recommend } = require("../dist/evidence");
const select = () =>
  recommend({ budget: 4, readings: [] })
    .choices.filter((t) => ["T4", "T9"].includes(t.id))
    .map(({ id, worst, expected, expectedCost, branches }) => ({
      id,
      worst,
      expected,
      expectedCost,
      sizes: branches.map((b) => b.size),
    }));
const real = select();
const t = collection.tests.find((t) => t.id === "T4");
t.patches = t.patches.map((p) => (p === "N1" ? "separate" : p));
console.log(JSON.stringify({ real, separatePatch: select() }, null, 2));
