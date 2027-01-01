// Standalone checker: no service, ranking, database or TypeScript imports.
const assert = require("node:assert/strict"),
  fs = require("node:fs");
function independent(c) {
  const rows = [[], []],
    positions = new Map(),
    out = [];
  function fact({ kind, a, b }) {
    const x = positions.get(a),
      y = positions.get(b);
    switch (kind) {
      case "same":
        return x.r === y.r;
      case "upper":
        return x.r === 0;
      case "turned":
        return x.flip;
      case "before":
        return x.r === y.r && x.k < y.k;
      default:
        throw Error("unknown fact");
    }
  }
  function fill(i) {
    if (i === 2 * c.length) {
      const boxes = new Set(
        c.cards
          .filter((card) => fact(card) !== card.yes)
          .map((card) => card.box),
      );
      if (boxes.size > c.allowance) return;
      out.push({
        key: rows
          .map((row) => row.map((t) => t.id + (t.flip ? "-" : "+")).join("."))
          .join("/"),
        denied: positions.get("Q").r === positions.get("N").r,
        answers: Object.fromEntries(
          c.tests.map((t) => [t.id, fact(t) ? "yes" : "no"]),
        ),
      });
      return;
    }
    const k = Math.floor(i / 2),
      r = i % 2;
    for (const f of c.fragments) {
      if (
        positions.has(f.id) ||
        !f.slots.includes(k) ||
        (!k && f.id !== "AB"[r])
      )
        continue;
      for (const flip of f.turn ? [true, false] : [false]) {
        const [l, h] = flip ? [...f.marks].reverse() : f.marks;
        if (k === 0 ? l !== "^" : "^$".includes(l)) continue;
        if (k === c.length - 1 ? h !== "$" : "^$".includes(h)) continue;
        if (k) {
          const last = rows[r][k - 1].h;
          if (l !== last && l !== "?" && last !== "?") continue;
        }
        const t = { id: f.id, r, k, h, flip };
        positions.set(f.id, t);
        rows[r].push(t);
        fill(i + 1);
        rows[r].pop();
        positions.delete(f.id);
      }
    }
  }
  fill(0);
  return out;
}
function proof(pool, readings) {
  const ids = Object.keys(readings)
    .filter((k) => readings[k] !== "blank")
    .sort();
  function result(set) {
    const w = pool.filter((x) =>
      set.every((k) => x.answers[k] === readings[k]),
    );
    const d = w.filter((x) => x.denied).length;
    return {
      total: w.length,
      negative: d,
      positive: w.length - d,
      verdict: !w.length
        ? "Conflict"
        : !d
          ? "Affirmed"
          : d === w.length
            ? "Denied"
            : "Disputed",
      witnesses: [
        w.find((x) => x.denied)?.key,
        w.find((x) => !x.denied)?.key,
      ].filter(Boolean),
    };
  }
  const all = result(ids),
    subsets = Array.from({ length: 2 ** ids.length }, (_, mask) =>
      ids.filter((_, i) => mask & (1 << i)),
    ).sort(
      (a, b) => a.length - b.length || (a.join(",") < b.join(",") ? -1 : 1),
    );
  const table = subsets.map((set) => ({
    set,
    ...result(set),
    withdrawalSurvivors: result(ids.filter((k) => !set.includes(k))).total,
  }));
  return {
    ...all,
    table,
    minimum:
      all.verdict === "Disputed"
        ? null
        : table.find((t) => t.verdict === all.verdict).set,
    withdraw:
      all.verdict === "Conflict"
        ? (table.find((t) => t.withdrawalSurvivors)?.set ?? null)
        : null,
  };
}
function verify(
  pkg,
  cut = pkg.events.length,
  original = pkg.opening.collection,
) {
  assert.deepEqual(pkg.opening.collection, original);
  assert.ok(Number.isInteger(cut) && cut >= 0 && cut <= pkg.events.length);
  const evidence = {};
  for (const { command: c } of pkg.events.slice(0, cut))
    if (["record", "revise"].includes(c.action)) evidence[c.test] = c.answer;
  const pool = independent(original);
  const check = proof(pool, evidence);
  if (cut === pkg.events.length) {
    const f = pkg.latest.finding;
    for (const k of ["total", "negative", "positive", "verdict"])
      assert.equal(f[k], check[k]);
    assert.deepEqual(
      f.explanation.minProof ?? f.explanation.minConflictCore,
      check.minimum,
    );
    assert.deepEqual(f.explanation.minWithdrawal, check.withdraw);
    for (const w of [f.strongestAffirmation, f.strongestDenial].filter(Boolean))
      assert.ok(
        pool.some(
          (x) =>
            x.key === w.key &&
            x.denied === (w === f.strongestDenial) &&
            Object.entries(evidence).every(
              ([k, v]) => v === "blank" || x.answers[k] === v,
            ),
        ),
      );
  }
  return { folio: pkg.folio, cut, evidence, ...check };
}
module.exports = { independent, proof, verify };
if (require.main === module) {
  const read = (f) => JSON.parse(fs.readFileSync(f));
  const pkg = read(process.argv[2]);
  console.log(
    JSON.stringify(
      verify(
        pkg,
        Number(process.argv[3] ?? pkg.events.length),
        process.argv[4] ? read(process.argv[4]) : undefined,
      ),
      null,
      2,
    ),
  );
}
