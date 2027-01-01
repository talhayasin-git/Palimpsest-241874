const { verify } = require("./verify.cjs"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const file = process.argv[2],
  pkg = JSON.parse(fs.readFileSync(file));
process.env.ARCHIVE_OPENING = file;
const { recommend, collection, analyse } = require("../dist/evidence"),
  { view, opening } = require("../dist/folio");
const report = [];
for (let cut = 0; cut <= pkg.events.length; cut++) {
  const state = cut ? pkg.events[cut - 1].snapshot : opening();
  const result = view(state, pkg.folio);
  const checked = verify(
    pkg,
    cut,
    require("../data/" + process.argv[3] + ".json"),
  );
  const f = result.finding;
  assert.equal(f.verdict, checked.verdict);
  assert.equal(f.total, checked.total);
  assert.equal(f.negative, checked.negative);
  assert.deepEqual(
    f.explanation.minProof ?? f.explanation.minConflictCore,
    checked.minimum,
  );
  assert.deepEqual(f.explanation.minWithdrawal, checked.withdraw);
  const plan = state.phase === "Study" ? recommend(state) : null;
  const patches = [
    ...new Set(collection.tests.flatMap((t) => t.patches)),
  ].filter((p) => !result.consumedPatches.includes(p));
  const variants = state.readings.map((r) => {
    const f = analyse(
      state.readings.map((x) => (x === r ? { ...x, answer: "blank" } : x)),
    );
    return {
      blank: r.test,
      total: f.total,
      denied: f.negative,
      affirmed: f.positive,
      pairs: f.pairs,
      verdict: f.verdict,
    };
  });
  report.push({
    version: cut,
    phase: state.phase,
    budget: state.budget,
    patches,
    available: result.available,
    proof: checked,
    transcriptions: f.transcriptions,
    weight: f.confidence,
    denial: f.strongestDenial,
    affirmation: f.strongestAffirmation,
    variants,
    plan: plan && {
      ...plan,
      choices: plan.choices.map((c) => ({
        ...c,
        branches: c.branches.map(({ nextChoices, ...rest }) => rest),
      })),
    },
  });
}
console.log(JSON.stringify(report, null, 2));
