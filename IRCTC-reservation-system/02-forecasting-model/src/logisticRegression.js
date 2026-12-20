import { createRng, shuffle } from '../../backend/src/shared/lib/random.js';

// Binary logistic regression, trained with mini-batch gradient descent (Adam)
// and L2 regularisation. Written out in full rather than pulled from a library
// so every step of the model can be read and explained.
//
//   z = b + Σ wᵢ · (xᵢ − μᵢ) / σᵢ          standardised inputs
//   p = 1 / (1 + e^(−z))                    probability of confirmation
//   loss = −[y·ln p + (1−y)·ln(1−p)] + λ/2 · Σ wᵢ²

export const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function standardise(X) {
  const n = X.length;
  const d = X[0].length;
  const mean = Array(d).fill(0);
  const std = Array(d).fill(0);
  for (const row of X) for (let j = 0; j < d; j += 1) mean[j] += row[j] / n;
  for (const row of X) for (let j = 0; j < d; j += 1) std[j] += (row[j] - mean[j]) ** 2 / n;
  for (let j = 0; j < d; j += 1) std[j] = Math.sqrt(std[j]) || 1;
  return { mean, std };
}

export function linear(model, x) {
  let z = model.bias;
  for (let j = 0; j < x.length; j += 1) z += model.weights[j] * ((x[j] - model.mean[j]) / model.std[j]);
  return z;
}

export const predictProba = (model, x) => sigmoid(linear(model, x));

export function trainLogistic(X, y, { epochs = 60, learningRate = 0.03, l2 = 1e-3, batchSize = 256, seed = 'wl-model', sampleWeight } = {}) {
  const d = X[0].length;
  const { mean, std } = standardise(X);
  const Z = X.map((row) => row.map((v, j) => (v - mean[j]) / std[j]));
  const w = sampleWeight ?? X.map(() => 1);

  const weights = Array(d).fill(0);
  let bias = 0;
  // Adam optimiser state
  const m = Array(d + 1).fill(0);
  const v = Array(d + 1).fill(0);
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  let step = 0;

  const rng = createRng(seed);
  const order = X.map((_, i) => i);
  const history = [];

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const epochOrder = shuffle(rng, order);
    let epochLoss = 0;
    let weightSum = 0;
    for (let start = 0; start < epochOrder.length; start += batchSize) {
      const batch = epochOrder.slice(start, start + batchSize);
      const grad = Array(d + 1).fill(0);
      let bw = 0;
      for (const i of batch) {
        let z = bias;
        for (let j = 0; j < d; j += 1) z += weights[j] * Z[i][j];
        const p = sigmoid(z);
        const err = (p - y[i]) * w[i];
        for (let j = 0; j < d; j += 1) grad[j] += err * Z[i][j];
        grad[d] += err;
        bw += w[i];
        const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
        epochLoss -= w[i] * (y[i] ? Math.log(pc) : Math.log(1 - pc));
      }
      weightSum += bw;
      step += 1;
      for (let j = 0; j <= d; j += 1) {
        let g = grad[j] / bw;
        if (j < d) g += l2 * weights[j];
        m[j] = beta1 * m[j] + (1 - beta1) * g;
        v[j] = beta2 * v[j] + (1 - beta2) * g * g;
        const mHat = m[j] / (1 - beta1 ** step);
        const vHat = v[j] / (1 - beta2 ** step);
        const delta = (learningRate * mHat) / (Math.sqrt(vHat) + eps);
        if (j < d) weights[j] -= delta;
        else bias -= delta;
      }
    }
    history.push(epochLoss / weightSum);
  }
  return { weights, bias, mean, std, history };
}
