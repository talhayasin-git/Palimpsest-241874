import { readFileSync } from "node:fs";
type Strip = {
  id: string;
  words: string;
  slots: number[];
  marks: string;
  ink: number;
  fibres: number;
  level: number;
  turn: boolean;
};
type Fact = { kind: string; a: string; b: string };
type Probe = Fact & { id: string; cost: number; patches: string[] };
type Collection = {
  name: string;
  length: number;
  budget: number;
  allowance: number;
  fragments: Strip[];
  cards: (Fact & { box: string; yes: boolean })[];
  tests: Probe[];
};
export type Reading = { test: string; answer: string; revision: number };
export type Position = { budget: number; readings: Reading[] };
const load = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
export const collection: Collection = load(
  process.env.COLLECTION === "ash" ? "ash" : "flood",
);
export const model = load("model");
export function probability(s: { ink: number; fibres: number; gap: number }) {
  const z = [1, s.ink / 100, s.fibres / 100, s.gap / 20].reduce(
    (n, x, i) => n + x * model.w[i],
    0,
  );
  return 1 / (1 + Math.exp(-z));
}
type Tile = Strip & { reverse: boolean; left: string; right: string };
type Rows = Tile[][];
export function holds(rows: Rows, rule: Fact) {
  const a = rows.findIndex((row) => row.some((t) => t.id === rule.a));
  const b = rows.findIndex((row) => row.some((t) => t.id === rule.b));
  switch (rule.kind) {
    case "upper":
      return a === 0;
    case "same":
      return a === b;
    case "turned":
      return rows[a].some((t) => t.id === rule.a && t.reverse);
    case "before":
      return (
        rows.flat().findIndex((t) => t.id === rule.a) <
        rows.flat().findIndex((t) => t.id === rule.b)
      );
    default:
      return false;
  }
}
export const join = (left: string, right: string) =>
  left === "?" || right === "?" || left === right;
function edge(a: Tile, b: Tile) {
  const x = {
    ink: 100 - Math.abs(a.ink - b.ink),
    fibres: 100 - Math.abs(a.fibres - b.fibres),
    gap: Math.abs(a.level - b.level),
  };
  return { from: a.id, to: b.id, ...x, p: probability(x) };
}
function describe(rows: Rows) {
  const rejected = collection.cards
    .filter((c) => holds(rows, c) !== c.yes)
    .map((c) => c.box);
  const seams = rows.flatMap((row) =>
    row.slice(1).map((b, i) => edge(row[i], b)),
  );
  const names = rows.map((row) =>
    row.map((t) => t.id + (t.reverse ? "-" : "+")),
  );
  const key = names.map((row) => row.join(".")).join("/");
  const score = seams.reduce((n, e) => n + Math.log(Math.max(e.p, 1e-9)), 0);
  const denied = holds(rows, { kind: "same", a: "Q", b: "N" });
  return {
    key,
    names,
    denied,
    rejected,
    score,
    seams,
    lines: rows.map((r) => r.map((t) => t.words).join(" ")),
    answers: Object.fromEntries(
      collection.tests.map((t) => [t.id, holds(rows, t) ? "yes" : "no"]),
    ),
  };
}
type World = ReturnType<typeof describe>;
function enumerate() {
  const out: World[] = [];
  const size = collection.length;
  const used = new Set<string>(),
    rows: Rows = [[], []];
  function visit(n: number) {
    if (n === 2 * size) {
      const w = describe(rows);
      if (w.rejected.length <= collection.allowance) out.push(w);
      return;
    }
    const col = n % size,
      r = Math.floor(n / size),
      line = rows[r];
    for (const s of collection.fragments) {
      if (
        used.has(s.id) ||
        !s.slots.includes(col) ||
        (col === 0 && s.id !== (r === 0 ? "A" : "B"))
      )
        continue;
      for (const reverse of s.turn ? [false, true] : [false]) {
        const left = s.marks[reverse ? 1 : 0],
          right = s.marks[reverse ? 0 : 1];
        if (col && !join(line[col - 1].right, left)) continue;
        if ((!col && left !== "^") || (col === size - 1 && right !== "$"))
          continue;
        line.push({ ...s, reverse, left, right });
        used.add(s.id);
        visit(n + 1);
        used.delete(s.id);
        line.pop();
      }
    }
  }
  visit(0);
  return out.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}
const worlds = enumerate();
function survivors(readings: Reading[]) {
  return worlds.filter((w) =>
    readings.every(
      (r) => r.answer === "blank" || w.answers[r.test] === r.answer,
    ),
  );
}
export function inspect(key: string, readings: Reading[]) {
  return survivors(readings).find((w) => w.key === key) ?? null;
}
function counts(pool: World[]) {
  const negative = pool.filter((w) => w.denied).length;
  return {
    negative,
    positive: pool.length - negative,
    pairs: negative * (pool.length - negative),
  };
}
export function analyse(readings: Reading[]) {
  const pool = survivors(readings);
  const { negative, positive, pairs } = counts(pool);
  const verdict = !pool.length
    ? "Conflict"
    : !negative
      ? "Affirmed"
      : !positive
        ? "Denied"
        : "Disputed";
  const sample = pool.slice(0, 12);
  const weights = pool.map((w) => Math.exp(w.score - (pool[0]?.score || 0)));
  const mass = weights.reduce((a, b) => a + b, 0);
  return {
    verdict,
    negative,
    positive,
    pairs,
    total: pool.length,
    confidence: mass
      ? weights.filter((_, i) => pool[i].denied).reduce((a, b) => a + b, 0) /
        mass
      : null,
    candidates: sample.map(({ key, score, denied, lines }) => ({
      key,
      score,
      denied,
      lines,
    })),
    contrast: pool.find((w) => w.denied !== pool[0].denied)?.key,
  };
}
export function remaining(s: Position) {
  const used = collection.tests.filter((t) =>
    s.readings.some((r) => r.test === t.id && r.answer !== "blank"),
  );
  const patches = used.flatMap((t) => t.patches);
  return collection.tests.filter(
    (t) =>
      t.cost <= s.budget &&
      !s.readings.some((r) => r.test === t.id) &&
      !t.patches.some((p) => patches.includes(p)),
  );
}
export function recommend(s: Position) {
  const cache = new Map<string, number>();
  function choose(
    pool: World[],
    tests: Probe[],
    credits: number,
    blank: boolean,
    depth: number,
  ) {
    const { pairs } = counts(pool);
    const result: {
      id: string;
      worst: number;
      mean: number;
      branches: { answer: string; size: number; pairs: number }[];
    }[] = [];
    if (!pairs) return result;
    for (const t of tests) {
      if (t.cost > credits) continue;
      const rest = tests.filter(
        (u) => u !== t && !u.patches.some((p) => t.patches.includes(p)),
      );
      const branches = [];
      for (const answer of blank ? ["yes", "no", "blank"] : ["yes", "no"]) {
        const next =
          answer === "blank"
            ? pool
            : pool.filter((w) => w.answers[t.id] === answer);
        if (!next.length) continue;
        const k = JSON.stringify([
          next.length,
          credits - t.cost,
          rest.map((x) => x.id),
          answer === "blank",
        ]);
        let value = cache.get(k);
        if (value === undefined) {
          const future =
            depth < 3
              ? choose(
                  next,
                  rest,
                  credits - t.cost,
                  blank && answer !== "blank",
                  depth + 1,
                )
              : [];
          value = future[0]?.worst ?? counts(next).pairs;
          cache.set(k, value);
        }
        branches.push({ answer, size: next.length, pairs: value });
      }
      result.push({
        id: t.id,
        worst: Math.max(...branches.map((b) => b.pairs)),
        mean: branches.reduce((a, b) => a + b.pairs, 0) / branches.length,
        branches,
      });
    }
    return result.sort(
      (a, b) =>
        a.worst - b.worst || a.mean - b.mean || a.id.localeCompare(b.id),
    );
  }
  const pool = survivors(s.readings);
  return {
    choices: choose(
      pool,
      remaining(s),
      s.budget,
      !s.readings.some((r) => r.answer === "blank"),
      0,
    ),
    states: cache.size,
  };
}
