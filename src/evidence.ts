import { readFileSync } from "node:fs";

export type Strip = {
  id: string;
  words: string;
  slots: number[];
  marks: string;
  ink: number;
  fibres: number;
  level: number;
  turn: boolean;
};
export type Fact = { kind: string; a: string; b: string };
export type Probe = Fact & { id: string; cost: number; patches: string[] };
export type Card = Fact & { box: string; yes: boolean };
export type Collection = {
  name: string;
  length: number;
  budget: number;
  allowance: number;
  fragments: Strip[];
  cards: Card[];
  tests: Probe[];
};
export type Reading = {
  test: string;
  answer: string;
  revision: number;
  reason?: string;
  revisedBy?: string;
};
export type Position = {
  budget: number;
  pending?: string;
  readings: Reading[];
};
export type ModelRecord = {
  version: string;
  algorithm?: string;
  featureOrder?: string[];
  transforms?: string[];
  w: number[];
  p?: number;
  brier?: number;
  devBrier?: number;
  constantBrier?: number;
  trainingBatches?: string;
  trainingRows?: number;
  seed?: number | null;
  command?: string;
  extra?: Record<string, unknown>;
};

const load = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));

export function validateCollection(c: Collection): Collection {
  if (!c || typeof c.name !== "string")
    throw new Error("Invalid collection name");
  if (!Number.isInteger(c.length) || c.length < 4 || c.length > 7)
    throw new Error("Row length must be an integer from 4 to 7");
  if (!Number.isInteger(c.budget) || c.budget < 0 || c.budget > 6)
    throw new Error("Budget must be an integer from 0 to 6");
  if (!Number.isInteger(c.allowance) || c.allowance < 0)
    throw new Error("Allowance must be a non-negative integer");
  if (
    !Array.isArray(c.fragments) ||
    c.fragments.length !== 2 * c.length ||
    c.fragments.length > 14
  )
    throw new Error("Fragments must match 2 * row length (max 14)");
  if (!Array.isArray(c.cards) || c.cards.length > 12)
    throw new Error("Cards must be an array of at most 12 entries");
  if (!Array.isArray(c.tests) || c.tests.length > 10)
    throw new Error("Tests must be an array of at most 10 entries");
  const ids = new Set(c.fragments.map((f) => f.id));
  if (ids.size !== c.fragments.length)
    throw new Error("Duplicate fragment ids");
  for (const required of ["A", "B", "Q", "W", "N"]) {
    if (!ids.has(required))
      throw new Error(`Missing required fragment ${required}`);
  }
  for (const f of c.fragments) {
    if (
      !/^[A-Za-z0-9_]+$/.test(f.id) ||
      typeof f.id !== "string" ||
      typeof f.words !== "string" ||
      !f.words.trim() ||
      typeof f.turn !== "boolean" ||
      ![f.ink, f.fibres, f.level].every(
        (v, i) => Number.isFinite(v) && v >= 0 && v <= (i === 2 ? 25 : 100),
      )
    )
      throw Error(
        "Invalid fragment identity, text, turn or instrument reading",
      );
    if (typeof f.marks !== "string" || f.marks.length !== 2)
      throw new Error(`Fragment ${f.id} must have 2 edge marks`);
    if (
      !Array.isArray(f.slots) ||
      !f.slots.length ||
      f.slots.some((s) => !Number.isInteger(s) || s < 0 || s >= c.length)
    )
      throw new Error(`Fragment ${f.id} has invalid slots`);
  }
  for (const rule of [...c.cards, ...c.tests]) {
    if (
      !["upper", "same", "before", "turned"].includes(rule.kind) ||
      !ids.has(rule.a) ||
      (["same", "before"].includes(rule.kind) && !ids.has(rule.b))
    )
      throw Error("Invalid evidence claim");
  }
  for (const card of c.cards)
    if (
      typeof card.yes !== "boolean" ||
      typeof card.box !== "string" ||
      !card.box.trim()
    )
      throw Error("Invalid catalogue card");
  const testIds = new Set<string>();
  for (const t of c.tests) {
    if (
      typeof t.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,20}$/.test(t.id) ||
      t.id === "STOP"
    )
      throw Error("Invalid test id");
    if (testIds.has(t.id)) throw new Error(`Duplicate test id ${t.id}`);
    testIds.add(t.id);
    if (!Number.isInteger(t.cost) || t.cost <= 0)
      throw new Error(`Test ${t.id} must have a positive integer cost`);
    if (
      !Array.isArray(t.patches) ||
      t.patches.length < 1 ||
      t.patches.some((x) => typeof x !== "string" || !x.trim()) ||
      new Set(t.patches).size !== t.patches.length
    )
      throw new Error(`Test ${t.id} must list at least one patch`);
  }
  return c;
}

import { createHash } from "node:crypto";
const source = process.env.COLLECTION || "flood";
if (!/^[a-zA-Z0-9_-]+$/.test(source))
  throw Error("Invalid collection filename");
const frozen = process.env.ARCHIVE_OPENING
  ? JSON.parse(readFileSync(process.env.ARCHIVE_OPENING, "utf8"))
  : null;
export const collection: Collection = validateCollection(
  frozen?.opening?.collection ?? load(source),
);
export const model: ModelRecord = frozen?.model ?? load("model");
export const collectionRevision =
  "catalogue-" +
  createHash("sha256")
    .update(JSON.stringify(collection))
    .digest("hex")
    .slice(0, 16);
export const archiveId =
  collectionRevision +
  "-" +
  createHash("sha256").update(JSON.stringify(model)).digest("hex").slice(0, 16);
export const clampProb = (p: number) =>
  Math.min(0.999999999, Math.max(0.000000001, p));

export function probabilityWithModel(
  s: { ink: number; fibres: number; gap: number },
  m: ModelRecord = model,
) {
  if (m.algorithm === "constant" && typeof m.p === "number") {
    return clampProb(m.p);
  }
  const ink = Math.min(100, Math.max(0, s.ink)) / 100;
  const fibres = Math.min(100, Math.max(0, s.fibres)) / 100;
  const gap = Math.min(25, Math.max(0, s.gap)) / 25;
  const features =
    m.algorithm === "logit-interaction"
      ? [1, ink, fibres, gap, ink * fibres, ink * gap, fibres * gap]
      : [1, ink, fibres, gap];
  const z = features.reduce((n, x, i) => n + x * (m.w[i] ?? 0), 0);
  const clampedZ = Math.max(-35, Math.min(35, z));
  return clampProb(1 / (1 + Math.exp(-clampedZ)));
}

export function probability(s: { ink: number; fibres: number; gap: number }) {
  return probabilityWithModel(s, model);
}

type Tile = Strip & { reverse: boolean; left: string; right: string };
type Rows = Tile[][];

export function holds(rows: Rows, rule: Fact) {
  const aRow = rows.findIndex((row) => row.some((t) => t.id === rule.a));
  const bRow = rows.findIndex((row) => row.some((t) => t.id === rule.b));
  if (aRow < 0) return false;
  switch (rule.kind) {
    case "upper":
      return aRow === 0;
    case "same":
      return bRow >= 0 && aRow === bRow;
    case "turned":
      return rows[aRow].some((t) => t.id === rule.a && t.reverse);
    case "before": {
      if (bRow < 0 || aRow !== bRow) return false;
      const ai = rows[aRow].findIndex((t) => t.id === rule.a);
      const bi = rows[aRow].findIndex((t) => t.id === rule.b);
      return ai < bi;
    }
    default:
      return false;
  }
}

export const join = (left: string, right: string) => {
  if (left === "^" || left === "$" || right === "^" || right === "$")
    return false;
  return left === "?" || right === "?" || left === right;
};

function edge(a: Tile, b: Tile) {
  const x = {
    ink: 100 - Math.abs(a.ink - b.ink),
    fibres: 100 - Math.abs(a.fibres - b.fibres),
    gap: Math.abs(a.level - b.level),
  };
  return { from: a.id, to: b.id, ...x, p: probability(x) };
}

export type RejectedCardGroup = {
  box: string;
  cards: { kind: string; a: string; b: string; yes: boolean }[];
};

const asciiCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function describe(rows: Rows, col: Collection) {
  const disagreeing = col.cards.filter((c) => holds(rows, c) !== c.yes);
  const groupMap = new Map<string, RejectedCardGroup["cards"]>();
  for (const c of disagreeing) {
    const arr = groupMap.get(c.box) ?? [];
    arr.push({ kind: c.kind, a: c.a, b: c.b, yes: c.yes });
    groupMap.set(c.box, arr);
  }
  const rejectedCards: RejectedCardGroup[] = Array.from(groupMap.entries())
    .sort((a, b) => asciiCompare(a[0], b[0]))
    .map(([box, cards]) => ({ box, cards }));
  const rejected = rejectedCards.map((g) => g.box);
  const seams = rows.flatMap((row, rIdx) =>
    row.slice(1).map((b, i) => ({
      row: rIdx === 0 ? "Dawn" : "Dusk",
      ...edge(row[i], b),
    })),
  );
  const names = rows.map((row) =>
    row.map((t) => t.id + (t.reverse ? "-" : "+")),
  );
  const key = names.map((row) => row.join(".")).join("/");
  const score = seams.reduce((n, e) => n + Math.log(clampProb(e.p)), 0);
  const denied = holds(rows, { kind: "same", a: "Q", b: "N" });
  const lines = rows.map((r) => r.map((t) => t.words).join(" "));
  const transcription = lines.join(" / ");
  return {
    key,
    names,
    denied,
    rejected,
    rejectedCards,
    score,
    seams,
    lines,
    transcription,
    answers: Object.fromEntries(
      col.tests.map((t) => [t.id, holds(rows, t) ? "yes" : "no"]),
    ),
  };
}

export type World = ReturnType<typeof describe>;

export function enumerateWorlds(
  col: Collection = collection,
  allowanceOverride?: number,
): World[] {
  const maxBoxes = allowanceOverride ?? col.allowance;
  const out: World[] = [];
  const size = col.length;
  const used = new Set<string>();
  const rows: Rows = [[], []];
  function visit(n: number) {
    if (n === 2 * size) {
      const w = describe(rows, col);
      if (w.rejected.length <= maxBoxes) out.push(w);
      return;
    }
    const colIdx = n % size;
    const r = Math.floor(n / size);
    const line = rows[r];
    for (const s of col.fragments) {
      if (
        used.has(s.id) ||
        !s.slots.includes(colIdx) ||
        (colIdx === 0 && s.id !== (r === 0 ? "A" : "B"))
      )
        continue;
      for (const reverse of s.turn ? [false, true] : [false]) {
        const left = s.marks[reverse ? 1 : 0];
        const right = s.marks[reverse ? 0 : 1];
        if (colIdx === 0 && left !== "^") continue;
        if (colIdx === size - 1 && right !== "$") continue;
        if (colIdx > 0 && !join(line[colIdx - 1].right, left)) continue;
        line.push({ ...s, reverse, left, right });
        used.add(s.id);
        visit(n + 1);
        used.delete(s.id);
        line.pop();
      }
    }
  }
  visit(0);
  return out.sort((a, b) => b.score - a.score || asciiCompare(a.key, b.key));
}

const worldsCache = new Map<number, World[]>();
function getWorlds(allowanceOverride?: number): World[] {
  const key = Math.min(
    allowanceOverride ?? collection.allowance,
    collection.cards.length,
  );
  let w = worldsCache.get(key);
  if (!w) {
    w = enumerateWorlds(collection, key);
    worldsCache.set(key, w);
  }
  return w;
}
// Eagerly enumerate default collection opening worlds at startup
const worlds = getWorlds(collection.allowance);

function filterPool(pool: World[], readings: Reading[]) {
  return pool.filter((w) =>
    readings.every(
      (r) => r.answer === "blank" || w.answers[r.test] === r.answer,
    ),
  );
}

function survivors(readings: Reading[], allowanceOverride?: number) {
  return filterPool(getWorlds(allowanceOverride), readings);
}

export function inspect(
  key: string,
  readings: Reading[],
  allowanceOverride?: number,
) {
  return (
    survivors(readings, allowanceOverride).find((w) => w.key === key) ?? null
  );
}

export function explainArrangement(
  key: string,
  readings: Reading[],
  allowanceOverride?: number,
) {
  const maxBoxes = allowanceOverride ?? collection.allowance;
  const admitted = inspect(key, readings, allowanceOverride);
  if (admitted) return { ...admitted, admitted: true, errors: [] as string[] };
  const errors: string[] = [];
  const trimmed = String(key || "").trim();
  const rowStrs = trimmed.split("/");
  if (rowStrs.length !== 2) {
    return {
      admitted: false,
      key: trimmed,
      errors: [
        "Format must have exactly two rows separated by '/' (Dawn/Dusk).",
      ],
    };
  }
  const byId = new Map(collection.fragments.map((f) => [f.id, f]));
  const seen = new Set<string>();
  const rows: Rows = [[], []];
  for (let r = 0; r < 2; r++) {
    const tokens = rowStrs[r].split(".");
    if (tokens.length !== collection.length) {
      errors.push(
        `${r === 0 ? "Dawn" : "Dusk"} row has ${tokens.length} strips; expected ${collection.length}.`,
      );
    }
    tokens.forEach((tok, colIdx) => {
      const m = /^([A-Za-z0-9_]+)([+-])$/.exec(tok);
      if (!m) {
        errors.push(
          `Invalid token "${tok}" at ${r === 0 ? "Dawn" : "Dusk"} col ${colIdx}; use ID+ or ID-.`,
        );
        return;
      }
      const [, id, sign] = m;
      const frag = byId.get(id);
      if (!frag) {
        errors.push(`Unknown fragment "${id}".`);
        return;
      }
      if (seen.has(id)) errors.push(`Fragment "${id}" appears more than once.`);
      seen.add(id);
      const reverse = sign === "-";
      if (reverse && !frag.turn)
        errors.push(`Fragment "${id}" cannot be reversed.`);
      if (!frag.slots.includes(colIdx))
        errors.push(
          `Fragment "${id}" is not permitted in column ${colIdx} (allowed: ${frag.slots.join(", ")}).`,
        );
      if (colIdx === 0 && id !== (r === 0 ? "A" : "B"))
        errors.push(
          `${r === 0 ? "Dawn" : "Dusk"} col 0 must contain ${r === 0 ? "A" : "B"}, not ${id}.`,
        );
      const left = frag.marks[reverse ? 1 : 0];
      const right = frag.marks[reverse ? 0 : 1];
      if (colIdx === 0 && left !== "^")
        errors.push(`Exterior left edge of ${id} is "${left}", expected "^".`);
      if (colIdx === collection.length - 1 && right !== "$")
        errors.push(
          `Exterior right edge of ${id} is "${right}", expected "$".`,
        );
      const line = rows[r];
      if (colIdx > 0 && line.length > 0) {
        const prev = line[line.length - 1];
        if (!join(prev.right, left))
          errors.push(
            `Seam ${prev.id}→${id} fails: marks "${prev.right}" and "${left}" do not match.`,
          );
      }
      line.push({ ...frag, reverse, left, right });
    });
  }
  const missing = collection.fragments
    .filter((f) => !seen.has(f.id))
    .map((f) => f.id);
  if (missing.length) errors.push(`Missing fragments: ${missing.join(", ")}.`);
  if (errors.length) {
    return { admitted: false, key: trimmed, errors };
  }
  const d = describe(rows, collection);
  if (d.rejected.length > maxBoxes) {
    errors.push(
      `Disputes ${d.rejected.length} distinct boxes (${d.rejected.join(", ")}), exceeding allowance ${maxBoxes}.`,
    );
  }
  for (const r of readings) {
    if (r.answer !== "blank" && d.answers[r.test] !== r.answer) {
      errors.push(
        `Conflicts with modern reading ${r.test}=${r.answer} (arrangement gives ${d.answers[r.test]}).`,
      );
    }
  }
  return { ...d, admitted: errors.length === 0, errors };
}

function counts(pool: World[]) {
  const negative = pool.filter((w) => w.denied).length;
  const positive = pool.length - negative;
  return {
    negative,
    positive,
    pairs: negative * positive,
  };
}

function verdictOf(pool: World[]) {
  if (!pool.length) return "Conflict";
  const { negative, positive } = counts(pool);
  if (!negative) return "Affirmed";
  if (!positive) return "Denied";
  return "Disputed";
}

function changedPositions(aKey: string, bKey: string) {
  const aRows = aKey.split("/").map((r) => r.split("."));
  const bRows = bKey.split("/").map((r) => r.split("."));
  const diffs: { row: string; col: number; a: string; b: string }[] = [];
  for (let r = 0; r < aRows.length; r++) {
    for (let c = 0; c < aRows[r].length; c++) {
      if (aRows[r][c] !== bRows[r][c]) {
        diffs.push({
          row: r === 0 ? "Dawn" : "Dusk",
          col: c,
          a: aRows[r][c],
          b: bRows[r][c],
        });
      }
    }
  }
  return diffs;
}

function findSmallestSubset(
  items: Reading[],
  predicate: (subset: Reading[]) => boolean,
): { subset: string[]; checked: number } | null {
  const sorted = [...items].sort((a, b) => asciiCompare(a.test, b.test));
  let checked = 0;
  for (let size = 0; size <= sorted.length; size++) {
    const chosen: Reading[] = [];
    const dfs = (start: number): string[] | null => {
      if (chosen.length === size) {
        checked++;
        if (predicate(chosen)) return chosen.map((r) => r.test);
        return null;
      }
      const need = size - chosen.length;
      for (let i = start; i <= sorted.length - need; i++) {
        chosen.push(sorted[i]);
        const res = dfs(i + 1);
        if (res) return res;
        chosen.pop();
      }
      return null;
    };
    const found = dfs(0);
    if (found) return { subset: found, checked };
  }
  return null;
}

export function checkSubsetExplanation(
  testIds: string[],
  readings: Reading[],
  allowanceOverride?: number,
) {
  const baseWorlds = getWorlds(allowanceOverride);
  const wanted = new Set(testIds);
  const subset = readings.filter(
    (r) => r.answer !== "blank" && wanted.has(r.test),
  );
  const pool = filterPool(baseWorlds, subset);
  const fullPool = filterPool(baseWorlds, readings);
  const { negative, positive, pairs } = counts(pool);
  const v = verdictOf(pool);
  const fullVerdict = verdictOf(fullPool);
  return {
    tests: subset.map((r) => r.test).sort(asciiCompare),
    size: subset.length,
    verdict: v,
    matchesFullVerdict: v === fullVerdict,
    total: pool.length,
    negative,
    positive,
    pairs,
  };
}

export function computeExplanation(
  readings: Reading[],
  allowanceOverride?: number,
) {
  const baseWorlds = getWorlds(allowanceOverride);
  const active = readings.filter((r) => r.answer !== "blank");
  const fullPool = filterPool(baseWorlds, active);
  const verdict = verdictOf(fullPool);
  const openingVerdict = verdictOf(baseWorlds);

  if (verdict === "Affirmed" || verdict === "Denied") {
    const res = findSmallestSubset(
      active,
      (sub) => verdictOf(filterPool(baseWorlds, sub)) === verdict,
    );
    return {
      kind: "decisive" as const,
      verdict,
      minProof: res?.subset ?? [],
      minConflictCore: null as string[] | null,
      minWithdrawal: null as string[] | null,
      openingConsistent: baseWorlds.length > 0,
      checked: res?.checked ?? 0,
      note:
        res && res.subset.length === 0
          ? `Physical rules and legacy cards alone force ${verdict}.`
          : `Smallest subset of nonblank modern readings that forces ${verdict} (checked ${res?.checked ?? 0} subsets in increasing size, lexicographical order).`,
    };
  }

  if (verdict === "Conflict") {
    if (baseWorlds.length === 0) {
      return {
        kind: "conflict" as const,
        verdict,
        minProof: null as string[] | null,
        minConflictCore: [] as string[],
        minWithdrawal: null as string[] | null,
        openingConsistent: false,
        checked: 1,
        note: "Opening evidence alone is inconsistent; no withdrawal of modern readings can repair it.",
      };
    }
    const core = findSmallestSubset(
      active,
      (sub) => filterPool(baseWorlds, sub).length === 0,
    );
    const withdrawal = findSmallestSubset(active, (withdraw) => {
      const drop = new Set(withdraw.map((w) => w.test));
      const kept = active.filter((r) => !drop.has(r.test));
      return filterPool(baseWorlds, kept).length > 0;
    });
    return {
      kind: "conflict" as const,
      verdict,
      minProof: null as string[] | null,
      minConflictCore: core?.subset ?? [],
      minWithdrawal: withdrawal?.subset ?? [],
      openingConsistent: true,
      checked: (core?.checked ?? 0) + (withdrawal?.checked ?? 0),
      note: "The minimal conflict core is the smallest set of readings already inconsistent with the fixed rules (explains WHY there is a conflict). The minimal withdrawal is the smallest set of readings to temporarily drop to restore at least one admissible arrangement (explains HOW to restore consistency across all overlapping conflicts).",
    };
  }

  return {
    kind: "disputed" as const,
    verdict,
    minProof: null as string[] | null,
    minConflictCore: null as string[] | null,
    minWithdrawal: null as string[] | null,
    openingConsistent: openingVerdict !== "Conflict",
    checked: 0,
    note: "Both denial and affirmation survive; supply supporting witnesses for each opposite reading.",
  };
}

export function analyse(readings: Reading[], allowanceOverride?: number) {
  const pool = survivors(readings, allowanceOverride);
  const { negative, positive, pairs } = counts(pool);
  const verdict = verdictOf(pool);
  const transcriptions = new Set(pool.map((w) => w.transcription)).size;
  const maxScore = pool[0]?.score ?? 0;
  const weights = pool.map((w) => Math.exp(w.score - maxScore));
  const mass = weights.reduce((a, b) => a + b, 0);
  const sample = pool.slice(0, 12);
  const strongestDenial = pool.find((w) => w.denied) ?? null;
  const strongestAffirmation = pool.find((w) => !w.denied) ?? null;
  const contrast =
    pool.length > 0
      ? (pool.find((w) => w.denied !== pool[0].denied)?.key ?? null)
      : null;

  const seamDiffs =
    strongestDenial && strongestAffirmation
      ? strongestDenial.seams
          .map((sd, i) => {
            const sa = strongestAffirmation.seams[i];
            const logD = Math.log(clampProb(sd.p));
            const logA = Math.log(clampProb(sa.p));
            return {
              position: `${sd.row} seam ${i % (collection.length - 1)}`,
              denialSeam: `${sd.from}→${sd.to}`,
              denialP: sd.p,
              affirmationSeam: `${sa.from}→${sa.to}`,
              affirmationP: sa.p,
              logDiff: logD - logA,
            };
          })
          .sort((a, b) => Math.abs(b.logDiff) - Math.abs(a.logDiff))
      : [];

  const diffPositions =
    strongestDenial && strongestAffirmation
      ? changedPositions(strongestDenial.key, strongestAffirmation.key)
      : [];

  const explanation = computeExplanation(readings, allowanceOverride);

  return {
    verdict,
    negative,
    positive,
    pairs,
    total: pool.length,
    transcriptions,
    confidence: mass
      ? weights.filter((_, i) => pool[i].denied).reduce((a, b) => a + b, 0) /
        mass
      : null,
    candidates: sample.map((w, i) => ({
      key: w.key,
      score: w.score,
      weight: mass ? weights[i] / mass : null,
      denied: w.denied,
      lines: w.lines,
      names: w.names,
      rejected: w.rejected,
      rejectedCards: w.rejectedCards,
    })),
    contrast,
    strongestDenial: strongestDenial
      ? {
          key: strongestDenial.key,
          score: strongestDenial.score,
          lines: strongestDenial.lines,
        }
      : null,
    strongestAffirmation: strongestAffirmation
      ? {
          key: strongestAffirmation.key,
          score: strongestAffirmation.score,
          lines: strongestAffirmation.lines,
        }
      : null,
    changedPositions: diffPositions,
    seamDiffs,
    explanation,
    modelVersion: model.version,
    collectionName: collection.name,
    collectionRevision,
    allowanceUsed: allowanceOverride ?? collection.allowance,
  };
}

export function remaining(s: Position) {
  const recordedIds = new Set(s.readings.map((r) => r.test));
  if (s.pending) recordedIds.add(s.pending);
  // Every reading (INCLUDING blank) consumes all of its patches permanently!
  const consumedPatches = new Set(
    collection.tests
      .filter((t) => recordedIds.has(t.id))
      .flatMap((t) => t.patches),
  );
  return collection.tests.filter(
    (t) =>
      t.cost <= s.budget &&
      !recordedIds.has(t.id) &&
      !t.patches.some((p) => consumedPatches.has(p)),
  );
}

export function consumedInventory(s: Position) {
  const recordedIds = new Set(s.readings.map((r) => r.test));
  if (s.pending) recordedIds.add(s.pending);
  const usedPatches = Array.from(
    new Set(
      collection.tests
        .filter((t) => recordedIds.has(t.id))
        .flatMap((t) => t.patches),
    ),
  ).sort(asciiCompare);
  return {
    usedTests: Array.from(recordedIds).sort(asciiCompare),
    consumedPatches: usedPatches,
    blankUsed: s.readings.some((r) => r.answer === "blank"),
  };
}

const EPS = 1e-9;

type PlanChoice = {
  id: string;
  cost: number;
  worst: number;
  expected: number;
  expectedCost: number;
  branches: {
    answer: string;
    probability: number;
    size: number;
    worst: number;
    expected: number;
    expectedCost: number;
    nextDecision: string;
    nextChoices: {
      id: string;
      worst: number;
      expected: number;
      expectedCost: number;
      branches: {
        answer: string;
        probability: number;
        size: number;
        worst: number;
        expected: number;
        expectedCost: number;
        nextDecision: string;
      }[];
    }[];
  }[];
};

function compareChoices(
  a: { id: string; worst: number; expected: number; expectedCost: number },
  b: { id: string; worst: number; expected: number; expectedCost: number },
) {
  if (a.worst !== b.worst) return a.worst - b.worst;
  if (Math.abs(a.expected - b.expected) > EPS) return a.expected - b.expected;
  if (Math.abs(a.expectedCost - b.expectedCost) > EPS)
    return a.expectedCost - b.expectedCost;
  if (a.id === "STOP" && b.id !== "STOP") return -1;
  if (b.id === "STOP" && a.id !== "STOP") return 1;
  return asciiCompare(a.id, b.id);
}

export function recommend(s: Position) {
  const start = performance.now();
  if (s.pending)
    return {
      suspended: true,
      reason: "Awaiting " + s.pending,
      recommended: "STOP",
      choices: [],
      cheapestBaseline: null,
      states: 0,
      runtimeMs: 0,
    };
  const baseWorlds = worlds;
  const activeIndices: number[] = [];
  for (let i = 0; i < baseWorlds.length; i++) {
    const w = baseWorlds[i];
    if (
      s.readings.every(
        (r) => r.answer === "blank" || w.answers[r.test] === r.answer,
      )
    ) {
      activeIndices.push(i);
    }
  }

  if (activeIndices.length === 0) {
    return {
      suspended: true,
      reason:
        "Conflict: no surviving arrangements; planning is suspended until evidence is reviewed.",
      recommended: "STOP",
      choices: [],
      cheapestBaseline: null,
      states: 0,
      runtimeMs: Number((performance.now() - start).toFixed(3)),
    };
  }

  const allTests = collection.tests;
  const testIndex = new Map(allTests.map((t, i) => [t.id, i]));
  const legalTests = remaining(s);
  const availMaskInit = legalTests.reduce(
    (mask, t) => mask | (1 << (testIndex.get(t.id) ?? 0)),
    0,
  );
  // Precompute conflict masks (tests sharing at least one patch with test i)
  const conflictMasks = allTests.map((t) => {
    let m = 0;
    for (let j = 0; j < allTests.length; j++) {
      if (
        j === testIndex.get(t.id) ||
        allTests[j].patches.some((p) => t.patches.includes(p))
      ) {
        m |= 1 << j;
      }
    }
    return m;
  });

  const deniedFlags = baseWorlds.map((w) => w.denied);
  const yesMasks = allTests.map((t) =>
    baseWorlds.map((w) => w.answers[t.id] === "yes"),
  );

  type MemoVal = {
    bestId: string;
    worst: number;
    expected: number;
    expectedCost: number;
  };
  const memo = new Map<string, MemoVal>();
  let greedy = false;

  function poolCounts(indices: number[]) {
    let neg = 0;
    for (const idx of indices) if (deniedFlags[idx]) neg++;
    const pos = indices.length - neg;
    return { neg, pos, pairs: neg * pos };
  }

  function stateKey(
    indices: number[],
    mask: number,
    credits: number,
    blankAllowed: boolean,
  ) {
    return `${credits}|${blankAllowed ? 1 : 0}|${mask}|${indices.join(",")}`;
  }

  function solve(
    indices: number[],
    mask: number,
    credits: number,
    blankAllowed: boolean,
  ): MemoVal {
    const k =
      (greedy ? "greedy" : "optimal") +
      stateKey(indices, mask, credits, blankAllowed);
    const hit = memo.get(k);
    if (hit) return hit;

    const { pairs } = poolCounts(indices);
    let best: MemoVal = {
      bestId: "STOP",
      worst: pairs,
      expected: pairs,
      expectedCost: 0,
    };

    const cheapest = greedy
      ? allTests
          .filter((t, i) => (mask >> i) & 1 && t.cost <= credits)
          .sort((a, b) => a.cost - b.cost || asciiCompare(a.id, b.id))[0]
      : null;
    if (pairs > 0) {
      for (let ti = 0; ti < allTests.length; ti++) {
        if (!((mask >> ti) & 1)) continue;
        const t = allTests[ti];
        if (t.cost > credits || (greedy && t !== cheapest)) continue;

        const yesArr: number[] = [];
        const noArr: number[] = [];
        const yFlags = yesMasks[ti];
        for (const idx of indices) {
          if (yFlags[idx]) yesArr.push(idx);
          else noArr.push(idx);
        }

        const nextMask = mask & ~conflictMasks[ti];
        const nextCredits = credits - t.cost;
        const totalYN = yesArr.length + noArr.length;
        const nonBlankMass = blankAllowed ? 0.8 : 1.0;

        let worst = 0;
        let expected = 0;
        let expCost = t.cost;

        if (yesArr.length > 0) {
          const p = (nonBlankMass * yesArr.length) / totalYN;
          const v = solve(yesArr, nextMask, nextCredits, blankAllowed);
          if (v.worst > worst) worst = v.worst;
          expected += p * v.expected;
          expCost += p * v.expectedCost;
        }
        if (noArr.length > 0) {
          const p = (nonBlankMass * noArr.length) / totalYN;
          const v = solve(noArr, nextMask, nextCredits, blankAllowed);
          if (v.worst > worst) worst = v.worst;
          expected += p * v.expected;
          expCost += p * v.expectedCost;
        }
        if (blankAllowed) {
          const p = 0.2;
          const v = solve(indices, nextMask, nextCredits, false);
          if (v.worst > worst) worst = v.worst;
          expected += p * v.expected;
          expCost += p * v.expectedCost;
        }

        const cand: MemoVal = {
          bestId: t.id,
          worst,
          expected,
          expectedCost: expCost,
        };
        if (
          greedy ||
          compareChoices(
            {
              id: cand.bestId,
              worst: cand.worst,
              expected: cand.expected,
              expectedCost: cand.expectedCost,
            },
            {
              id: best.bestId,
              worst: best.worst,
              expected: best.expected,
              expectedCost: best.expectedCost,
            },
          ) < 0
        ) {
          best = cand;
        }
      }
    }

    memo.set(k, best);
    return best;
  }

  function listLevel(
    indices: number[],
    mask: number,
    credits: number,
    blankAllowed: boolean,
    expandDepth: number,
  ) {
    const { pairs } = poolCounts(indices);
    const items: PlanChoice[] = [
      {
        id: "STOP",
        cost: 0,
        worst: pairs,
        expected: pairs,
        expectedCost: 0,
        branches: [],
      },
    ];
    if (pairs > 0) {
      for (let ti = 0; ti < allTests.length; ti++) {
        if (!((mask >> ti) & 1)) continue;
        const t = allTests[ti];
        if (t.cost > credits) continue;

        const yesArr: number[] = [];
        const noArr: number[] = [];
        const yFlags = yesMasks[ti];
        for (const idx of indices) {
          if (yFlags[idx]) yesArr.push(idx);
          else noArr.push(idx);
        }

        const nextMask = mask & ~conflictMasks[ti];
        const nextCredits = credits - t.cost;
        const totalYN = yesArr.length + noArr.length;
        const nonBlankMass = blankAllowed ? 0.8 : 1.0;

        const branchSpecs: {
          answer: string;
          prob: number;
          arr: number[];
          blankNext: boolean;
        }[] = [];
        if (yesArr.length > 0)
          branchSpecs.push({
            answer: "yes",
            prob: (nonBlankMass * yesArr.length) / totalYN,
            arr: yesArr,
            blankNext: blankAllowed,
          });
        if (noArr.length > 0)
          branchSpecs.push({
            answer: "no",
            prob: (nonBlankMass * noArr.length) / totalYN,
            arr: noArr,
            blankNext: blankAllowed,
          });
        if (blankAllowed)
          branchSpecs.push({
            answer: "blank",
            prob: 0.2,
            arr: indices,
            blankNext: false,
          });

        let worst = 0;
        let expected = 0;
        let expCost = t.cost;
        const branches: PlanChoice["branches"] = [];

        for (const b of branchSpecs) {
          const val = solve(b.arr, nextMask, nextCredits, b.blankNext);
          if (val.worst > worst) worst = val.worst;
          expected += b.prob * val.expected;
          expCost += b.prob * val.expectedCost;

          const nextChoices =
            expandDepth > 0
              ? listLevel(
                  b.arr,
                  nextMask,
                  nextCredits,
                  b.blankNext,
                  expandDepth - 1,
                ).map((nc) => ({
                  id: nc.id,
                  worst: nc.worst,
                  expected: nc.expected,
                  expectedCost: nc.expectedCost,
                  branches: nc.branches.map((nb) => ({
                    answer: nb.answer,
                    probability: nb.probability,
                    size: nb.size,
                    worst: nb.worst,
                    expected: nb.expected,
                    expectedCost: nb.expectedCost,
                    nextDecision: nb.nextDecision,
                  })),
                }))
              : [];

          branches.push({
            answer: b.answer,
            probability: b.prob,
            size: b.arr.length,
            worst: val.worst,
            expected: val.expected,
            expectedCost: val.expectedCost,
            nextDecision: val.bestId,
            nextChoices,
          });
        }

        items.push({
          id: t.id,
          cost: t.cost,
          worst,
          expected: expected,
          expectedCost: expCost,
          branches,
        });
      }
    }
    return items.sort(compareChoices);
  }

  const blankAllowed = !s.readings.some((r) => r.answer === "blank");
  const choices = listLevel(
    activeIndices,
    availMaskInit,
    s.budget,
    blankAllowed,
    1,
  );

  // Cheapest legal inspection baseline (tie-break ascending id)
  const cheapestTest =
    poolCounts(activeIndices).pairs > 0 && legalTests.length > 0
      ? [...legalTests].sort(
          (a, b) => a.cost - b.cost || asciiCompare(a.id, b.id),
        )[0]
      : null;
  const states = memo.size + 1;
  greedy = true;
  const cheapestChoice = {
    ...solve(activeIndices, availMaskInit, s.budget, blankAllowed),
    id: cheapestTest?.id ?? "STOP",
    cost: cheapestTest?.cost ?? 0,
  };
  return {
    suspended: false,
    recommended: choices[0]?.id ?? "STOP",
    blankAllowed,
    budget: s.budget,
    openingPairs: poolCounts(activeIndices).pairs,
    choices,
    cheapestBaseline: cheapestChoice
      ? {
          id: cheapestChoice.id,
          cost: cheapestChoice.cost,
          worst: cheapestChoice.worst,
          expected: cheapestChoice.expected,
          expectedCost: cheapestChoice.expectedCost,
        }
      : null,
    states,
    runtimeMs: Number((performance.now() - start).toFixed(3)),
  };
}

export function buildMuseumLabel(
  folioId: string,
  version: number,
  finding: ReturnType<typeof analyse>,
  readings: Reading[],
) {
  const active = readings.filter((r) => r.answer !== "blank");
  const cite = active.length
    ? active.map((r) => `${r.test}=${r.answer}`).join(", ")
    : "opening catalogue cards alone";
  let body: string;
  if (finding.verdict === "Affirmed") {
    body = `Folio ${folioId} (v${version}) records an Affirmed reading across ${finding.total} admissible arrangements based on ${cite}. In every surviving arrangement, the word "not" belongs to the warden's account rather than the queen's. This reflects only what the surviving depositions state, not a historical verdict on Queen Saira's conduct.`;
  } else if (finding.verdict === "Denied") {
    body = `Folio ${folioId} (v${version}) records a Denied reading across ${finding.total} admissible arrangements based on ${cite}. In every surviving arrangement, the word "not" attaches to the queen's deposition. This reflects only what the surviving depositions state, not a historical verdict on Queen Saira's conduct.`;
  } else if (finding.verdict === "Disputed") {
    body = `Folio ${folioId} (v${version}) remains Disputed: ${finding.negative} denial and ${finding.positive} affirmation arrangements survive under ${cite}. The opposing readings are ${finding.strongestDenial?.key} and ${finding.strongestAffirmation?.key}. This label summarizes textual reconstructions only, not a historical verdict on Queen Saira's conduct.`;
  } else {
    const core =
      finding.explanation.minConflictCore?.join(", ") || "opening rules";
    body = `Folio ${folioId} (v${version}) stands in Conflict: no physical arrangement satisfies ${cite} (minimal conflict: ${core}). Archival review is required before replacing the inscription. This notice reports documentary contradiction only, not a historical verdict on Queen Saira's conduct.`;
  }
  const words = body.split(/\s+/);
  return words.length <= 90 ? body : words.slice(0, 90).join(" ");
}
