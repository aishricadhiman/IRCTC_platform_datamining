// Evaluation metrics for a probability forecast.

const round = (v, digits = 4) => Math.round(v * 10 ** digits) / 10 ** digits;

// Area under the ROC curve: the chance a randomly chosen confirmed ticket gets
// a higher score than a randomly chosen unconfirmed one (0.5 = guessing).
export function auc(y, scores) {
  const pairs = scores.map((s, i) => [s, y[i]]).sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  let positives = 0;
  for (let i = 0; i < pairs.length; ) {
    let j = i;
    while (j < pairs.length && pairs[j][0] === pairs[i][0]) j += 1;
    const avgRank = (i + j + 1) / 2; // ranks are 1-based, ties share the average rank
    for (let k = i; k < j; k += 1) if (pairs[k][1]) {
      rankSum += avgRank;
      positives += 1;
    }
    i = j;
  }
  const negatives = pairs.length - positives;
  if (!positives || !negatives) return NaN;
  return (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives);
}

export function logLoss(y, p) {
  let sum = 0;
  for (let i = 0; i < y.length; i += 1) {
    const q = Math.min(1 - 1e-12, Math.max(1e-12, p[i]));
    sum -= y[i] ? Math.log(q) : Math.log(1 - q);
  }
  return sum / y.length;
}

// Mean squared error of the probability (lower is better; 0.25 = always saying 50%).
export const brier = (y, p) => y.reduce((s, yi, i) => s + (p[i] - yi) ** 2, 0) / y.length;

export function confusion(y, p, threshold = 0.5) {
  const c = { tp: 0, fp: 0, tn: 0, fn: 0 };
  y.forEach((yi, i) => {
    const hat = p[i] >= threshold;
    if (hat && yi) c.tp += 1;
    else if (hat) c.fp += 1;
    else if (yi) c.fn += 1;
    else c.tn += 1;
  });
  const precision = c.tp / (c.tp + c.fp || 1);
  const recall = c.tp / (c.tp + c.fn || 1);
  return { ...c, accuracy: round((c.tp + c.tn) / y.length), precision: round(precision), recall: round(recall), f1: round((2 * precision * recall) / (precision + recall || 1)) };
}

// Reliability table: within each band of predicted probability, how often
// tickets were actually confirmed. A calibrated model has predicted ≈ observed.
export function calibration(y, p, bins = 10) {
  const rows = Array.from({ length: bins }, (_, i) => ({ from: i / bins, to: (i + 1) / bins, count: 0, predicted: 0, observed: 0 }));
  y.forEach((yi, i) => {
    const row = rows[Math.min(bins - 1, Math.floor(p[i] * bins))];
    row.count += 1;
    row.predicted += p[i];
    row.observed += yi;
  });
  return rows
    .filter((r) => r.count)
    .map((r) => ({ band: `${Math.round(r.from * 100)}–${Math.round(r.to * 100)}%`, count: r.count, predicted: round(r.predicted / r.count, 3), observed: round(r.observed / r.count, 3) }));
}

export function evaluate(y, p) {
  return {
    samples: y.length,
    confirmedRate: round(y.reduce((a, b) => a + b, 0) / y.length),
    auc: round(auc(y, p)),
    logLoss: round(logLoss(y, p)),
    brier: round(brier(y, p)),
    atHalf: confusion(y, p, 0.5),
    calibration: calibration(y, p),
  };
}
