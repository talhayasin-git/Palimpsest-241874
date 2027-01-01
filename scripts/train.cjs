const fs = require("node:fs");
const rows = require("../data/archive.json");

const fitSplit = rows.filter((r) => r.batch >= 1 && r.batch <= 75);
const devSplit = rows.filter((r) => r.batch >= 76 && r.batch <= 90);
const refitSplit = rows.filter((r) => r.batch >= 1 && r.batch <= 90);
const testSplit = rows.filter((r) => r.batch >= 91 && r.batch <= 120);

const clamp = (p) => Math.min(0.999999999, Math.max(0.000000001, p));
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
const brier = (data, pred) =>
  mean(data.map((r) => (clamp(pred(r)) - r.joined) ** 2));

const featuresBase = (s) => [1, s.ink / 100, s.fibres / 100, s.gap / 25];
const featuresInter = (s) => {
  const i = s.ink / 100;
  const f = s.fibres / 100;
  const g = s.gap / 25;
  return [1, i, f, g, i * f, i * g, f * g];
};

function fitLogit(data, featFn, epochs = 220, lr = 0.025, l2 = 0.0002) {
  const dim = featFn(data[0]).length;
  const w = Array(dim).fill(0);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const rate = lr / (1 + epoch * 0.01);
    for (const s of data) {
      const x = featFn(s);
      const p = sigmoid(x.reduce((a, b, i) => a + b * w[i], 0));
      const delta = s.joined - p;
      for (let i = 0; i < dim; i++) {
        const reg = i === 0 ? 0 : l2 * w[i];
        w[i] += rate * (x[i] * delta - reg);
      }
    }
  }
  return w;
}

// 1. Constant baseline fitted on 1-75
const constPDev = mean(fitSplit.map((r) => r.joined));
const constDevBrier = brier(devSplit, () => constPDev);

// 2. Logistic regression fitted on 1-75
const logitWDev = fitLogit(fitSplit, featuresBase);
const logitDevBrier = brier(devSplit, (s) =>
  sigmoid(featuresBase(s).reduce((a, b, i) => a + b * logitWDev[i], 0)),
);

// 3. Interaction logistic regression (L2 regularized) fitted on 1-75
const interWDev = fitLogit(fitSplit, featuresInter, 220, 0.025, 0.0005);
const interDevBrier = brier(devSplit, (s) =>
  sigmoid(featuresInter(s).reduce((a, b, i) => a + b * interWDev[i], 0)),
);

const candidates = [
  { name: "constant", devBrier: constDevBrier },
  { name: "logit", devBrier: logitDevBrier },
  { name: "logit-interaction", devBrier: interDevBrier },
].sort((a, b) => a.devBrier - b.devBrier);

const chosen = candidates[0].name;

// Refit selected model on batches 1..90
const constPRefit = mean(refitSplit.map((r) => r.joined));
const constTestBrier = brier(testSplit, () => constPRefit);

const logitW = fitLogit(refitSplit, featuresBase);
const logitTestBrier = brier(testSplit, (s) =>
  sigmoid(featuresBase(s).reduce((a, b, i) => a + b * logitW[i], 0)),
);

const interW = fitLogit(refitSplit, featuresInter, 220, 0.025, 0.0005);
const interTestBrier = brier(testSplit, (s) =>
  sigmoid(featuresInter(s).reduce((a, b, i) => a + b * interW[i], 0)),
);

const model = {
  version: chosen === "logit-interaction" ? "logit-inter-2" : "logit-2",
  algorithm: chosen,
  featureOrder:
    chosen === "logit-interaction"
      ? [
          "bias",
          "ink/100",
          "fibres/100",
          "gap/25",
          "ink*fibres",
          "ink*gap",
          "fibres*gap",
        ]
      : ["bias", "ink/100", "fibres/100", "gap/25"],
  transforms: [
    "clamp ink to [0,100], divide by 100",
    "clamp fibres to [0,100], divide by 100",
    "clamp gap to [0,25], divide by 25",
    "clamp logit z to [-35,35], sigmoid p clamped to [1e-9, 1-1e-9]",
  ],
  w: chosen === "logit-interaction" ? interW : chosen === "logit" ? logitW : [],
  p: chosen === "constant" ? constPRefit : undefined,
  trainingBatches: "1-75 (select), 1-90 (refit)",
  devBatches: "76-90",
  evalBatches: "91-120",
  trainingRows: refitSplit.length,
  seed: null,
  command: "npm run train",
  devBrier: candidates[0].devBrier,
  brier:
    chosen === "logit-interaction"
      ? interTestBrier
      : chosen === "logit"
        ? logitTestBrier
        : constTestBrier,
  input: "data/archive.json",
  inputSha256: require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(rows))
    .digest("hex"),
  refits: { constant: constPRefit, logit: logitW, interaction: interW },
  optimizer: {
    epochs: 220,
    learningRate: 0.025,
    decay: 0.01,
    l2: [0.0002, 0.0005],
    order: "file",
  },
  comparison: {
    dev: {
      constant: constDevBrier,
      logit: logitDevBrier,
      "logit-interaction": interDevBrier,
    },
    test: {
      constant: constTestBrier,
      logit: logitTestBrier,
      "logit-interaction": interTestBrier,
    },
  },
};

fs.writeFileSync("data/model.json", JSON.stringify(model, null, 2) + "\n");
console.log(JSON.stringify(model, null, 2));
