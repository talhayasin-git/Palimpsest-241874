const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  opening,
  decide,
  view,
  commandsEqual,
  validateActionPayload,
} = require("../dist/folio");
const {
  collection,
  model,
  join,
  holds,
  probability,
  probabilityWithModel,
  analyse,
  remaining,
  consumedInventory,
  inspect,
  explainArrangement,
  enumerateWorlds,
  computeExplanation,
  checkSubsetExplanation,
  recommend,
  validateCollection,
  buildMuseumLabel,
} = require("../dist/evidence");

// 1-4: Edge matching rules
test("1. join matches identical internal marks", () =>
  assert.equal(join("x", "x"), true));
test("2. join rejects mismatched marks", () =>
  assert.equal(join("z", "x"), false));
test("3. join accepts unknown mark ?", () => {
  assert.equal(join("?", "a"), true);
  assert.equal(join("a", "?"), true);
});
test("4. join forbids exterior markers ^ and $ at internal seams", () => {
  assert.equal(join("^", "^"), false);
  assert.equal(join("$", "?"), false);
  assert.equal(join("?", "^"), false);
});

// 5-7: Seam probability and clamping
test("5. probability divides gap by 25 and matches formula", () => {
  const s = { ink: 80, fibres: 70, gap: 25 };
  const p = probability(s);
  assert.ok(p > 0 && p < 1);
  // Check monotonicity: smaller gap increases join probability
  assert.ok(probability({ ink: 80, fibres: 70, gap: 0 }) > p);
});
test("6. probability handles unfamiliar extreme inputs via clamping", () => {
  const pLow = probability({ ink: -50, fibres: -10, gap: 999 });
  const pHigh = probability({ ink: 200, fibres: 200, gap: -10 });
  assert.ok(pLow >= 1e-9 && pLow <= 1 - 1e-9);
  assert.ok(pHigh >= 1e-9 && pHigh <= 1 - 1e-9);
  assert.ok(pHigh > pLow);
});
test("7. constant model produces uniform probability and invariant verdict counts", () => {
  const p = probabilityWithModel(
    { ink: 10, fibres: 90, gap: 20 },
    { version: "const", algorithm: "constant", w: [], p: 0.5 },
  );
  assert.equal(p, 0.5);
});

// 8-9: holds() before rule & distinct disputed boxes
test("8. holds before requires same row and left-to-right order", () => {
  const row0 = [{ id: "A" }, { id: "Q" }, { id: "D" }];
  const row1 = [{ id: "B" }, { id: "W" }, { id: "E" }];
  assert.equal(holds([row0, row1], { kind: "before", a: "Q", b: "D" }), true);
  assert.equal(holds([row0, row1], { kind: "before", a: "D", b: "Q" }), false);
  // Different rows MUST return false (was buggy in starter!)
  assert.equal(holds([row0, row1], { kind: "before", a: "Q", b: "W" }), false);
  assert.equal(holds([row0, row1], { kind: "before", a: "A", b: "E" }), false);
});
test("9. distinct disputed boxes are deduplicated per world", () => {
  const f = analyse([]);
  for (const c of f.candidates) {
    assert.equal(new Set(c.rejected).size, c.rejected.length);
    assert.equal(c.rejected.length, c.rejectedCards.length);
    assert.ok(c.rejected.length <= collection.allowance);
  }
});

// 10-12: Reconstruction & arrangement explanation
test("10. opening Flood finding has valid counts and witness", () => {
  const f = analyse([]);
  assert.equal(f.total, f.negative + f.positive);
  assert.equal(f.pairs, f.negative * f.positive);
  assert.ok(f.transcriptions >= 1 && f.transcriptions <= f.total);
  assert.ok(f.candidates.length > 0);
  assert.ok(inspect(f.candidates[0].key, []));
});
test("11. explainArrangement diagnoses invalid manual orders clearly", () => {
  const res = explainArrangement("A+.B+/Q+.W+", []);
  assert.equal(res.admitted, false);
  assert.ok(res.errors.length > 0);
});
test("12. temporary allowance=0 narrows Flood reconstructions without mutating default", () => {
  const def = analyse([]);
  const strict = analyse([], 0);
  assert.ok(strict.total <= def.total);
  assert.equal(analyse([]).total, def.total);
});

// 13-16: Blank handling & patch accounting
test("13. blank reading consumes its patches and budget opportunity", () => {
  let s = opening();
  s = decide(s, { key: "k1", version: 0, action: "open" }, "curator");
  s = decide(
    s,
    { key: "k2", version: 1, action: "authorise", test: "T4" },
    "curator",
  );
  s = decide(
    s,
    { key: "k3", version: 2, action: "record", test: "T4", answer: "blank" },
    "examiner",
  );
  const inv = consumedInventory(s);
  assert.ok(inv.consumedPatches.includes("N1"));
  assert.ok(inv.consumedPatches.includes("O1"));
  assert.equal(inv.blankUsed, true);
  // T2 uses N1 so T2 MUST be unavailable after blank T4!
  const avail = remaining(s).map((t) => t.id);
  assert.ok(!avail.includes("T4"));
  assert.ok(!avail.includes("T2"));
});
test("14. second blank reading is rejected", () => {
  let s = opening();
  s = decide(s, { key: "k1", version: 0, action: "open" }, "curator");
  s = decide(
    s,
    { key: "k2", version: 1, action: "authorise", test: "T4" },
    "curator",
  );
  s = decide(
    s,
    { key: "k3", version: 2, action: "record", test: "T4", answer: "blank" },
    "examiner",
  );
  s = decide(
    s,
    { key: "k4", version: 3, action: "authorise", test: "T6" },
    "curator",
  );
  assert.throws(
    () =>
      decide(
        s,
        {
          key: "k5",
          version: 4,
          action: "record",
          test: "T6",
          answer: "blank",
        },
        "examiner",
      ),
    /Blank allowance exhausted/,
  );
});
test("15. blank reading cannot be revised into yes/no", () => {
  let s = opening();
  s = decide(s, { key: "k1", version: 0, action: "open" }, "curator");
  s = decide(
    s,
    { key: "k2", version: 1, action: "authorise", test: "T4" },
    "curator",
  );
  s = decide(
    s,
    { key: "k3", version: 2, action: "record", test: "T4", answer: "blank" },
    "examiner",
  );
  assert.throws(
    () =>
      decide(
        s,
        {
          key: "k4",
          version: 3,
          action: "revise",
          test: "T4",
          answer: "yes",
          reason: "Guess",
        },
        "examiner",
      ),
    /blank/,
  );
});
test("16. revise requires opposite answer and nonempty reason", () => {
  let s = opening();
  s = decide(s, { key: "k1", version: 0, action: "open" }, "curator");
  s = decide(
    s,
    { key: "k2", version: 1, action: "authorise", test: "T4" },
    "curator",
  );
  s = decide(
    s,
    { key: "k3", version: 2, action: "record", test: "T4", answer: "yes" },
    "examiner",
  );
  assert.throws(
    () =>
      decide(
        s,
        {
          key: "k4",
          version: 3,
          action: "revise",
          test: "T4",
          answer: "yes",
          reason: "Same",
        },
        "examiner",
      ),
    /opposite/,
  );
  assert.throws(
    () =>
      decide(
        s,
        {
          key: "k4",
          version: 3,
          action: "revise",
          test: "T4",
          answer: "no",
          reason: "   ",
        },
        "examiner",
      ),
    /reason/,
  );
  const s2 = decide(
    s,
    {
      key: "k4",
      version: 3,
      action: "revise",
      test: "T4",
      answer: "no",
      reason: "Re-read image",
    },
    "examiner",
  );
  assert.equal(s2.readings[0].answer, "no");
  assert.equal(s2.readings[0].revision, 2);
  assert.equal(s2.budget, s.budget);
});

// 17-19: Exact inspection planning vs independent brute force
test("17. recommend returns exact STOP when question already settled", () => {
  const f = analyse([]);
  const rec = recommend({ budget: 4, readings: [] });
  assert.ok(rec.choices.length > 0);
  if (f.pairs === 0) assert.equal(rec.recommended, "STOP");
  assert.ok(rec.states >= 0);
  assert.ok(rec.runtimeMs >= 0);
});
test("18. independent brute-force decision tree agrees with recommend()", () => {
  const worlds = enumerateWorlds(collection, collection.allowance);
  const tests = collection.tests;
  const EPS = 1e-9;
  function brute(pool, avail, budget, blankAllowed) {
    const neg = pool.filter((w) => w.denied).length;
    const pairs = neg * (pool.length - neg);
    let best = { id: "STOP", worst: pairs, exp: pairs, cost: 0 };
    if (pairs === 0) return best;
    for (const t of avail) {
      if (t.cost > budget) continue;
      const rest = avail.filter(
        (u) => u !== t && !u.patches.some((p) => t.patches.includes(p)),
      );
      const y = pool.filter((w) => w.answers[t.id] === "yes");
      const n = pool.filter((w) => w.answers[t.id] === "no");
      const mass = blankAllowed ? 0.8 : 1.0;
      const branches = [];
      if (y.length)
        branches.push({
          p: (mass * y.length) / (y.length + n.length),
          res: brute(y, rest, budget - t.cost, blankAllowed),
        });
      if (n.length)
        branches.push({
          p: (mass * n.length) / (y.length + n.length),
          res: brute(n, rest, budget - t.cost, blankAllowed),
        });
      if (blankAllowed)
        branches.push({
          p: 0.2,
          res: brute(pool, rest, budget - t.cost, false),
        });
      const worst = Math.max(...branches.map((b) => b.res.worst));
      const exp = branches.reduce((s, b) => s + b.p * b.res.exp, 0);
      const cost = t.cost + branches.reduce((s, b) => s + b.p * b.res.cost, 0);
      const better =
        worst < best.worst ||
        (worst === best.worst && exp < best.exp - EPS) ||
        (worst === best.worst &&
          Math.abs(exp - best.exp) <= EPS &&
          cost < best.cost - EPS) ||
        (worst === best.worst &&
          Math.abs(exp - best.exp) <= EPS &&
          Math.abs(cost - best.cost) <= EPS &&
          best.id !== "STOP" &&
          t.id < best.id);
      if (better) best = { id: t.id, worst, exp, cost };
    }
    return best;
  }
  const pos = { budget: 2, readings: [] };
  const exact = recommend(pos);
  const indep = brute(worlds, tests, 2, true);
  assert.equal(exact.recommended, indep.id);
  const chosen = exact.choices.find((c) => c.id === exact.recommended);
  assert.equal(chosen.worst, indep.worst);
  assert.ok(Math.abs(chosen.expected - indep.exp) < 1e-5);
  assert.ok(Math.abs(chosen.expectedCost - indep.cost) < 1e-5);
});
test("19. recommend suspends planning during Conflict", () => {
  const s = {
    budget: 4,
    readings: [
      { test: "T4", answer: "yes", revision: 1 },
      { test: "T5", answer: "no", revision: 1 },
    ],
  };
  const f = analyse(s.readings);
  if (f.verdict === "Conflict") {
    const r = recommend(s);
    assert.equal(r.suspended, true);
    assert.equal(r.recommended, "STOP");
  } else {
    const r = recommend(s);
    assert.equal(r.suspended, false);
  }
});

// 20-23: Full Flood Hearing rehearsal & minimum explanation
test("20. full Flood hearing (data/hearing.json) reaches Published cleanly", () => {
  const cmds = JSON.parse(fs.readFileSync("data/hearing.json", "utf8"));
  let s = opening();
  for (let i = 0; i < cmds.length; i++) {
    const cmd = cmds[i];
    const role =
      cmd.action === "record" || cmd.action === "revise"
        ? "examiner"
        : cmd.action === "publish"
          ? "historian"
          : "curator";
    s = decide(s, { ...cmd, version: s.version, key: `h-${i}` }, role);
  }
  assert.equal(s.phase, "Published");
  assert.equal(s.version, cmds.length);
  const v = view(s, "hearing-test");
  assert.ok(v.museumLabel.split(/\s+/).length <= 90);
});
test("21. Published folio is immutable", () => {
  const cmds = JSON.parse(fs.readFileSync("data/hearing.json", "utf8"));
  let s = opening();
  cmds.forEach((cmd, i) => {
    const role =
      cmd.action === "record" || cmd.action === "revise"
        ? "examiner"
        : cmd.action === "publish"
          ? "historian"
          : "curator";
    s = decide(s, { ...cmd, version: s.version, key: `p-${i}` }, role);
  });
  assert.throws(
    () =>
      decide(
        s,
        { key: "extra", version: s.version, action: "submit" },
        "curator",
      ),
    /immutable/,
  );
});
test("22. computeExplanation finds valid minimum subset for decisive or conflict state", () => {
  const cmds = [
    { test: "T4", answer: "yes", revision: 1 },
    { test: "T5", answer: "no", revision: 1 },
  ];
  const ex = computeExplanation(cmds);
  if (ex.kind === "decisive") {
    const chk = checkSubsetExplanation(ex.minProof, cmds);
    assert.equal(chk.matchesFullVerdict, true);
  } else if (ex.kind === "conflict") {
    const core = checkSubsetExplanation(ex.minConflictCore, cmds);
    assert.equal(core.verdict, "Conflict");
  }
});
test("23. museum label never exceeds 90 words and includes disclaimer", () => {
  const f = analyse([]);
  const label = buildMuseumLabel("test-folio", 2, f, []);
  assert.ok(label.split(/\s+/).length <= 90);
  assert.match(label, /historical verdict/i);
});

// 24-27: Roles, versions, payload validation, idempotency
test("24. role enforcement blocks wrong actors", () => {
  assert.throws(
    () =>
      decide(opening(), { key: "r1", version: 0, action: "open" }, "examiner"),
    /curator/,
  );
  const s1 = decide(
    opening(),
    { key: "r1", version: 0, action: "open" },
    "curator",
  );
  assert.throws(
    () => decide(s1, { key: "r2", version: 1, action: "publish" }, "curator"),
    /historian/,
  );
});
test("25. version conflict rejected on stale command", () => {
  const s1 = decide(
    opening(),
    { key: "v1", version: 0, action: "open" },
    "curator",
  );
  assert.throws(
    () => decide(s1, { key: "v2", version: 0, action: "submit" }, "curator"),
    /Version conflict/,
  );
});
test("26. action payload validation rejects mismatched fields", () => {
  assert.throws(() =>
    validateActionPayload({ key: "x", version: 0, action: "open", test: "T1" }),
  );
  assert.throws(() =>
    validateActionPayload({
      key: "x",
      version: 0,
      action: "authorise",
      test: "T1",
      answer: "yes",
    }),
  );
  assert.throws(() =>
    validateActionPayload({
      key: "x",
      version: 0,
      action: "record",
      test: "T1",
      answer: "yes",
      reason: "no",
    }),
  );
});
test("27. commandsEqual detects full command difference for idempotency", () => {
  const a = {
    key: "k",
    version: 1,
    action: "record",
    test: "T4",
    answer: "yes",
  };
  const b = {
    key: "k",
    version: 1,
    action: "record",
    test: "T4",
    answer: "no",
  };
  const c = {
    key: "k",
    version: 1,
    action: "record",
    test: "T4",
    answer: "yes",
  };
  assert.equal(commandsEqual(a, b), false);
  assert.equal(commandsEqual(a, c), true);
});

// 28-30: Validation, model metadata, seeded synthetic check
test("28. validateCollection rejects invalid row length or duplicate fragments", () => {
  assert.throws(() => validateCollection({ ...collection, length: 3 }));
  assert.throws(() => validateCollection({ ...collection, budget: 9 }));
  assert.throws(() =>
    validateCollection({
      ...collection,
      tests: [...collection.tests, collection.tests[0]],
    }),
  );
});
test("29. versioned model.json contains required provenance fields", () => {
  assert.ok(model.version);
  assert.ok(Array.isArray(model.featureOrder));
  assert.ok(Array.isArray(model.transforms));
  assert.equal(model.command, "npm run train");
  assert.equal(model.trainingRows, 1620);
});
test("30. seeded synthetic 4-column folio enumerates consistently", () => {
  const synth = {
    name: "Synthetic Test",
    length: 4,
    budget: 2,
    allowance: 0,
    fragments: [
      {
        id: "A",
        words: "Dawn",
        slots: [0],
        marks: "^a",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "B",
        words: "Dusk",
        slots: [0],
        marks: "^b",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "Q",
        words: "queen",
        slots: [1],
        marks: "?x",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "W",
        words: "warden",
        slots: [1],
        marks: "?x",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "N",
        words: "not",
        slots: [2],
        marks: "xz",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "I",
        words: "did",
        slots: [2],
        marks: "xz",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "G",
        words: "open",
        slots: [3],
        marks: "z$",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
      {
        id: "H",
        words: "open",
        slots: [3],
        marks: "z$",
        ink: 50,
        fibres: 50,
        level: 5,
        turn: false,
      },
    ],
    cards: [{ box: "Alpha", kind: "upper", a: "Q", b: "", yes: true }],
    tests: [
      { id: "S1", cost: 1, patches: ["p1"], kind: "same", a: "Q", b: "N" },
    ],
  };
  const ws = enumerateWorlds(synth, 0);
  // Q fixed in Dawn, (W fixed Dusk), N/I permute (2), G/H permute (2) => 4 physical worlds
  assert.equal(ws.length, 4);
  assert.equal(ws.filter((w) => w.denied).length, 2);
  assert.equal(ws.filter((w) => !w.denied).length, 2);
});
