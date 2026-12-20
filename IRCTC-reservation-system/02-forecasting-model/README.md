# 02 · Forecasting model: will this waitlisted ticket be confirmed?

When a class is full, the system still sells tickets on a waiting list
(`GNWL 14`, `PQWL 3`, ...). The passenger's real question is *"will I get a
berth?"*. This folder answers it with a trained model: a probability that a
ticket waitlisted today holds a **confirmed berth (CNF) after chart
preparation**. It is shown under every waitlisted date in the train list:
*"72% · High chance of confirmation"*.

![Model pipeline](diagrams/model-pipeline.png)

## Results (shipped model `wl-20260930-214246`)

Held-out test set of 6 000 tickets, compared with the rule it replaced
(position ÷ pool size ≤ 4% → "high", ≤ 12% → "probable", else "less"):

| Metric | Old rule | Model | Meaning |
|---|---|---|---|
| AUC | 0.750 | **0.917** | chance a confirmed ticket is ranked above an unconfirmed one (0.5 = guessing) |
| Log loss | 0.570 | **0.359** | penalty for confident wrong answers (lower is better) |
| Brier score | 0.192 | **0.116** | mean squared error of the probability (0.25 = always saying 50%) |
| Accuracy at 50% | 72.1% | **83.3%** | |
| Precision / recall | 0.64 / 0.76 | **0.79 / 0.81** | for "will be confirmed" |

Calibration: when the model says *x%*, about *x%* of those tickets are confirmed.

| Predicted | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| Observed | 2% | 14% | 20% | 32% | 40% | 53% | 62% | 73% | 88% | 97% |

Full numbers: [`model/evaluation.json`](model/evaluation.json).

## The problem, as data

**Target:** `confirmed` = 1 if the passenger holds a CNF berth after the chart, 0 otherwise (still RAC, or dropped).

**Inputs** — what the reservation engine knows the moment it shows a waitlist position ([`src/features.js`](src/features.js)):

| Input | Feature(s) | Why it matters |
|---|---|---|
| position in the list | `log_position` | more people ahead → less likely |
| position ÷ berths in the pool | `wl_ratio` | WL 20 in a 300-berth pool is not WL 20 in a 30-berth pool |
| (RAC seats + position) ÷ berths | `queue_ratio` | RAC passengers are ahead of every waitlisted one |
| berths in the pool | `log_pool_size` | bigger pools see more cancellations in absolute numbers |
| days until departure | `days_ahead`, `sqrt_days_ahead` | more time → more cancellations, with diminishing returns |
| little time and far back | `ratio_x_little_time` | position matters most when the train leaves soon |
| weekend train | `weekend` | busier trains, fewer cancellations |
| waiting-list type | `wl_RL`, `wl_PQ`, `wl_RS`, `wl_TQ`, `wl_OTHER` (GN is the baseline) | each type draws from a different pool ([04](../04-reservation-quota-seat-allotment/README.md)) |
| class | `class_1A` … `class_2S` (SL is the baseline) | cancellation habits differ by class |

The same `featureVector()` is used for training and for serving, so the model
is never asked about numbers computed differently from the ones it learned on.

## Where the training data comes from

Indian Railways does not publish which waitlisted tickets got confirmed, so
the model starts from **simulated histories** and then keeps learning from
**real outcomes** recorded by this system.

### 1. Simulation ([`src/simulator.js`](src/simulator.js))

40 000 waitlisted tickets are drawn (class, waiting-list type, position, days
ahead, weekend) and each is played forward to chart time, using the booking
engine's own quota split and queue limits
([`quotaRules.js`](../04-reservation-quota-seat-allotment/src/quotaRules.js)):

1. Every confirmed passenger in the pool may cancel. The probability grows with the days left, `1 − e^−(days+1)/12`, and is scaled by class (SL 14%, 3A 11%, 1A 8%, …). It is lower for Tatkal (×0.4, no refund) and weekend trains (×0.85), and varies by route popularity (log-normal noise) and festival rush (8% of trains, ×0.5).
2. RAC and waitlisted passengers ahead may cancel too; waitlisted ones are 1.6× as likely.
3. At chart preparation the general quota also receives the unsold berths of every other quota: quota release, Poisson-distributed, about 3.5% of the class.
4. Freed berths go to the head of the queue. The ticket is confirmed if the freed berths reach its place.

Confirmation rates this produces, by waiting list: **GNWL 59%, RLWL 33%, PQWL 24%, RSWL 18%, TQWL 1%**.
That is the order the rules imply.

### 2. Real outcomes ([`src/observations.js`](src/observations.js))

Every chart preparation publishes `chart.prepared` with the outcome of each
ticket that was waitlisted when booked. The forecasting service stores them in
the `forecastObservations` collection (table `forecast_observations` in
[06](../06-er-diagram-and-database/README.md)). On retraining they are added to
the training data, each counting **three times** a simulated ticket. Once there
are at least 20, 30% of them are held back as a real-data test set.

## The model ([`src/logisticRegression.js`](src/logisticRegression.js))

Logistic regression, written out in full (no ML library) so every step can be read:

```
x̂ᵢ = (xᵢ − μᵢ) / σᵢ                      standardise with training means and deviations
z  = b + Σ wᵢ · x̂ᵢ
p  = 1 / (1 + e^(−z))                    probability of confirmation
loss = −[y·ln p + (1−y)·ln(1−p)] + λ/2·Σwᵢ²   λ = 0.001
```

Trained with mini-batch gradient descent (Adam, batch 256, learning rate 0.03,
40 epochs; loss 0.399 → 0.359). Data split 70 / 15 / 15 (train / validation / test).
Logistic regression was chosen because it is fast enough to run inline for
every availability shown, is calibrated by construction, and its weights can be
explained. The largest standardised weights:

| Feature | Weight | Reading |
|---|---|---|
| `sqrt_days_ahead` | +1.72 | time for cancellations is the strongest help |
| `queue_ratio` | −1.68 | how far back in the queue, relative to the pool |
| `wl_TQ` | −1.51 | Tatkal waiting lists rarely clear |
| `log_position` | −1.15 | |
| `log_pool_size` | +0.91 | |
| `wl_PQ`, `wl_RL`, `wl_RS` | −0.50, −0.37, −0.23 | the carve-out lists do worse than GNWL |

Labels: probability ≥ 65% → *High chance*, ≥ 35% → *Probable*, else *Less chance*.

## Serving and the model registry

- [`src/predictor.js`](src/predictor.js) holds the current model in memory. [`inventoryService.getAvailability`](../04-reservation-quota-seat-allotment/src/inventoryService.js) calls `predictWaitlist()` for every waitlisted availability, adding under 1 ms per call.
- [`src/registry.js`](src/registry.js) keeps the model in [`model/wl-confirmation-model.json`](model/wl-confirmation-model.json) and, with Redis, in `irctc:forecast:model`. Publishing a model announces `forecast.model-updated`; the reservation and forecast services reload it **without a restart** ([05](../05-redis-and-service-sync/README.md)).
- Without a model file, predictions fall back to the old three-band rule.

## API (`/api/forecast`, the forecast service)

| Endpoint | Who | What |
|---|---|---|
| `GET /model` | anyone | model card: version, training data, metrics, coefficients |
| `POST /waitlist` | anyone | `{ wlType, position, poolSize, racTotal, daysAhead, classCode, weekend }` → probability, level, label and the factors that moved it |
| `GET /observations` | staff | real outcomes recorded so far, by waiting-list type |
| `POST /retrain` | admin | retrain on fresh simulation + real outcomes, publish, audit-log it |

```bash
curl -s -X POST localhost:5050/api/forecast/waitlist -H 'Content-Type: application/json' \
  -d '{"wlType":"GNWL","position":12,"poolSize":210,"racTotal":17,"daysAhead":20,"classCode":"3A"}'
# → { "prediction": { "probability": 0.76, "percent": 76, "level": "HIGH", ... }, "factors": [...] }
```

## Run

```bash
npm run forecast:train                        # writes model/*.json and data/training-sample.csv
npm run forecast:train -- --samples 80000 --seed another-seed
npm run test:unit                             # includes tests/model.test.mjs
```

Files: `model/wl-confirmation-model.json` (weights, means, deviations,
thresholds), `model/evaluation.json` (all metrics, calibration, coefficients,
confirmation rates), and `data/training-sample.csv` (the first 1 000 simulated
tickets, for inspection).

## Limits

- **Simulated training data.** The model is as good as the simulation's assumptions until enough real outcomes exist; the feedback loop is there to replace them.
- **One ticket in isolation.** Group bookings are predicted per passenger, and the chance that a whole party is confirmed together is not modelled.
- **Only the current snapshot.** The model does not see the trend (how fast this train's list has been moving), which a sequence model could use.
