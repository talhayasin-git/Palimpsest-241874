const rows = require("../data/archive.json");
const {
  model,
  probability,
  probabilityWithModel,
  analyse,
} = require("../dist/evidence");

const refit = rows.filter((r) => r.batch <= 90);
const test = rows.filter((r) => r.batch > 90);
const mean = (a) => (a.length ? a.reduce((n, v) => n + v, 0) / a.length : null);
const constP = mean(refit.map((s) => s.joined));

function summary(predict) {
  const bins = Array.from({ length: 5 }, () => []);
  const obs = test.map((row) => {
    const p = predict(row);
    const idx = p === 1 ? 4 : Math.min(4, Math.floor(p * 5));
    bins[idx].push({ p, y: row.joined });
    return (p - row.joined) ** 2;
  });
  return {
    n: obs.length,
    brier: mean(obs),
    bands: bins.map((b, i) => ({
      interval:
        i === 4
          ? "[0.8, 1.0]"
          : `[${(i / 5).toFixed(1)}, ${((i + 1) / 5).toFixed(1)})`,
      n: b.length,
      predicted: mean(b.map((s) => s.p)),
      observed: mean(b.map((s) => s.y)),
    })),
  };
}

const f = analyse([]);
const report = {
  selectedModel: model.version,
  algorithm: model.algorithm,
  constant: summary(() =>
    probabilityWithModel(
      { ink: 0, fibres: 0, gap: 0 },
      { version: "const", algorithm: "constant", w: [], p: constP },
    ),
  ),
  activeModel: summary(probability),
  logit: summary((row) =>
    probabilityWithModel(row, { algorithm: "logit", w: model.refits.logit }),
  ),
  interaction: summary((row) =>
    probabilityWithModel(row, {
      algorithm: "logit-interaction",
      w: model.refits.interaction,
    }),
  ),
  constantRanking: {
    denialWeight: f.total ? f.negative / f.total : null,
    verdict: f.verdict,
    top: require("../dist/evidence")
      .enumerateWorlds()
      .map((w) => w.key)
      .sort()
      .slice(0, 5)
      .map((key) => ({
        key,
        score:
          2 *
          (require("../dist/evidence").collection.length - 1) *
          Math.log(constP),
        weight: 1 / f.total,
      })),
  },
  openingAnalysis: {
    verdict: f.verdict,
    total: f.total,
    transcriptions: f.transcriptions,
    denialWeight: f.confidence,
    strongestDenial: f.strongestDenial,
    strongestAffirmation: f.strongestAffirmation,
    topSeamDiffs: f.seamDiffs.slice(0, 5),
  },
};

console.log(JSON.stringify(report, null, 2));
