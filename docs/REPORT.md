# PALIMPSEST — Final Exam Engineering Report (CS-301L, Fall 2026)

## 1. Summary of Defects Found & Fixed from Starter Baseline (`tag: baseline`, commit `68f6088`)

| Area | Starter Defect | Fix Implemented | Evidence / Check |
|---|---|---|---|
| Seam Model (`src/evidence.ts`) | Divided `gap` by `20` instead of `25` while `train.cjs` divided by `25`. | Aligned `probabilityWithModel()` to divide `gap` by `25`, clamp inputs (`ink/fibres` `[0,100]`, `gap` `[0,25]`), clamp logit `z` to `[-35,35]`, and clamp `p` to `[1e-9, 1-1e-9]`. | Tests 5–7, `npm run evaluate` |
| Legacy Card Rule (`src/evidence.ts`) | `holds()` for `before` checked flattened index across both rows. | Updated `before` to require `aRow === bRow` and `ai < bi`. | Test 8 |
| Disputed Box Counting (`src/evidence.ts`) | Mapped each disagreeing card to `box` without deduplicating distinct boxes. | Grouped disagreeing cards under their box name (`rejectedCards`) and counted distinct box names (`rejected`). | Test 9 |
| Blank Patch Accounting (`src/evidence.ts`) | `remaining()` ignored blank readings, failing to consume patches. | Consumed patches for **all** recorded readings (including `blank`) and enforced max-one-blank allowance per folio. | Tests 13–15 |
| Optimal Planner (`src/evidence.ts`) | Keyed memo cache on `next.length` instead of survivor set identity; capped depth at 3; used unweighted average; omitted `expectedCost` and `STOP` tie-break. | Implemented exact dynamic programming keyed on exact surviving world indices, remaining budget, test mask, and blank flag; 0.20 blank / 0.80 proportional yes-no weighting; 3-key comparison (`worst`, `expected`, `expectedCost` with `1e-9` tolerance, `STOP` before ID, ascending ASCII ID); Conflict suspension; cheapest-first baseline comparison; 2-level expandable policy. | Tests 17–19 (verified against independent brute-force tree) |
| Empty Pool Crash (`src/evidence.ts`) | `analyse()` accessed `pool[0].denied` when `pool` was empty (Conflict). | Guarded `pool.length === 0`, added distinct transcription count, seam diffs, minimal proof / conflict core / withdrawal solver, arbitrary subset checker, and ≤90-word museum label. | Tests 10, 19, 22, 23 |
| Revision & Conflict Rules (`src/folio.ts`) | Allowed revising `blank` readings, same-answer revisions, and authorisations during Conflict; did not reject action-mismatched fields. | Enforced `validateActionPayload`, suspended `authorise` at `Conflict`, blocked revising `blank`, required opposite answer and nonempty reason, incremented revision cleanly without spending credits/patches, made `Published` immutable. | Tests 15, 16, 20, 21, 24–27 |
| Redis Cache Isolation (`src/store.ts`) | Cached live and historical reads under the same key `folio:<id>`. | Separated keys by collection revision, model version, and view (`:live` vs `:v<cut>`); added `X-Cache: hit|miss|bypass` header and `palimpsest_cache_up` / `palimpsest_db_up` gauges; Redis failures gracefully bypass cache. | Live API test (`?at=0` vs live) |
| Idempotency Replay (`src/store.ts`) | Checked only `actor` and `action`; returned current live state instead of original snapshot. | Compared full canonical command (`action`, `version`, `test`, `answer`, `reason`, `actor`), returned `view(prev.snapshot)` with `X-Idempotent-Replay: true`, threw `409 Conflict` on mismatch, did not double-count `palimpsest_decisions_total`. | Live API test + Test 27 |
| Prometheus & Grafana (`ops/`) | `prometheus.yml` used invalid key `folio_name` instead of `job_name`; `board.json` queried `up{folio="palimpsest"}` instead of `job="palimpsest"`. | Fixed `job_name` and `job="palimpsest"`, added `ops/alerts.yml` (loss of redundancy & p95 > 500ms), mounted alerts in `compose.yaml`, added cache hit ratio & DB/cache health panels. | `ops/prometheus.yml`, `ops/board.json`, `ops/alerts.yml` |
| Lock Timeout (`src/store.ts`) | PostgreSQL transactions had no bounded lock wait. | Added `SET LOCAL lock_timeout = '5000'` before `pg_advisory_xact_lock(hashtext($1))` and `pessimistic_write` row lock. | `src/store.ts` |

## 2. Seam Modelling & Evaluation (`npm run train`, `npm run evaluate`)

- **Splits**: Fit/select on batches `1–75`, dev validation on `76–90`, refit winning model on `1–90` (`1,620` rows), final held-out evaluation on `91–120` (`540` rows).
- **Model Comparison (Brier score, lower is better)**:
  - Constant positive fraction (`p = 0.4352`): dev `0.2451`, test `0.2436`
  - Logistic regression (`logit-2`, **selected**): dev `0.1846`, test `0.1596`
  - L2 Interaction Logistic (`logit-interaction`): dev `0.1856`, test `0.1609`
- **Calibration Bands (Held-out batches 91–120, `logit-2`)**:
  - `[0.0, 0.2)`: n=146, mean predicted `0.1033`, observed `0.0753`
  - `[0.2, 0.4)`: n=122, mean predicted `0.2964`, observed `0.2541`
  - `[0.4, 0.6)`: n=104, mean predicted `0.4945`, observed `0.4904`
  - `[0.6, 0.8)`: n=90, mean predicted `0.6997`, observed `0.7333`
  - `[0.8, 1.0]`: n=78, mean predicted `0.8873`, observed `0.8590`
- **Opening Flood Depositions (`flood-v1`)**: `Disputed`, `32` physical arrangements (`4` distinct transcriptions), denial weight `0.4980`. Strongest seam difference between top denial and top affirmation is `Dawn seam 2` (`D→N` p=0.8470 vs `D→I` p=0.9749, Δln(p)=−0.1406). Note: correlated seams mean summing log-probabilities treats seams as conditionally independent, so the combined weight is a ranking signal, not proof of fact. Changing only the model changes scores, weights, and tie ordering—physical admissibility, survivor counts, verdict, and minimal explanations remain invariant.

## 3. Rehearsal & Replay Results

- **Flood Depositions (`data/hearing.json` → `exports/flood-hearing.json`)**:
  - Opened, authorised `T4` (`yes`), authorised `T5` (`no`), submitted, published at `v7` (`Affirmed`, `4` physical arrangements, `minProof: ["T4", "T5"]`).
  - Independent replay matched at both `v3` (`Disputed`, `8` survivors, `4/4`, `16` pairs) and `v7` (`Affirmed`, `4` survivors) with `agreed: true, divergence: null`.
  - Museum label (≤90 words): *"Folio replayed-folio (v7) records an Affirmed reading across 4 admissible arrangements based on T4=yes, T5=no. In every surviving arrangement, the word "not" belongs to the warden's account rather than the queen's. This reflects only what the surviving depositions state, not a historical verdict on Queen Saira's conduct."*
- **Ash Copy Appeal (`data/appeal.json` → `exports/ash-appeal.json`)**:
  - `v6` (before recording `L3`): `Affirmed` (`1` survivor, `minProof: ["L1"]`).
  - `v7` (after recording `L3=no`): `Conflict` (`0` survivors, `minConflictCore: ["L1", "L2", "L3"]`, `minWithdrawal: ["L1"]`).
  - `v8–v9` (examiner revises `L3` to `yes`, reason `"Second reading of the archived image."`): `Affirmed` restored (`1` survivor, `minProof: ["L1"]`, `L3` at `rev 2`, zero extra credits/patches consumed).
  - Independent replay agreed at `v6`, `v7`, and `v9`.

## 4. Measured Performance (`scripts/load.cjs`, seed `202701`)

- **Hardware**: Intel Core i7-10700 (16 cores), 8.4 GB RAM, Windows.
- **Workload**: 100 warmup reads, then 1,000 operations at 20 concurrent clients (900 reads + 100 independent folio `open` decisions).
- **Healthy Local Run (`exports/load-flood.json`)**:
  - Throughput: `633.2 ops/s` (`1,579.2 ms` wall time)
  - Read latency: p50 `23.98 ms`, **p95 `38.53 ms`** (target < 500 ms)
  - Write latency: p50 `101.99 ms`, p95 `142.26 ms`
  - Conflicts: `0`, Unexpected errors: `0` (`0.00%`, target < 1%)
  - Accepted keys reconciled: `100 / 100`

## 5. Significant Engineering Decisions (ADR Summary)

1. **Exact Minimax DP over Exact Survivor Set Identity**: Chose bitmask + exact sorted world indices in memoization instead of heuristic `pool.length` bucketing. *Constraint*: starter cache collided on distinct pools of equal size. *Evidence to reconsider*: row lengths > 7 where survivor counts grow beyond fast JS memoization.
2. **Version-Scoped Immutable Cache Keys + Graceful Bypass**: Separated `:live` and `:v<cut>` keys rather than skipping Redis for historical views. *Constraint*: historical reads must never return stale live state and Redis outages must not halt archival decisions. *Evidence to reconsider*: memory pressure under thousands of historical snapshots (reduce historical TTL).
3. **Archival Assumption — Conditional Seam Independence & Non-Blank Proof Semantics**: Kept product-of-seam-probabilities strictly as a ranking heuristic (never a verdict threshold) and kept all physical rules + legacy cards fixed in minimal-proof explanations. *Constraint*: an examiner reading or misfiled box must be separable from a historical judgment on the queen's conduct.

## 6. Clean Launch Commands

```bash
# Local single-process (Flood)
npm ci && npm run build && npm test && npm start

# Local single-process (Ash)
COLLECTION=ash DB_FILE=ash.sqlite npm start

# Multi-replica Docker Compose (PostgreSQL + Redis + NGINX + Prometheus + Grafana)
node scripts/setup.cjs
docker build -t palimpsest:local .
docker compose up --no-build -d --wait
BASE_URL=http://127.0.0.1:8080 node --env-file=.env scripts/rehearsal.cjs
BASE_URL=http://127.0.0.1:8080 node --env-file=.env scripts/load.cjs
```

## 7. Automated Verification & AI Assistance Record

- `npm test`: **30 / 30 passing** independent unit, planner-brute-force, rehearsal, validation, and security-contract checks.
- Live HTTP security & idempotency verification: `401` unauth, `403` wrong role, `400` unknown/mismatched fields, `409` stale version and reused key mismatch, `X-Idempotent-Replay: true` returning original `v1` snapshot even at `v2`, `?at=0` isolated from live view, `/export` free of tokens.
- **AI Assistance**: Used AI assistance to audit the starter codebase for planted defects, refactor domain/API/UI modules, design the brute-force oracle test, and draft documentation. Every claim was verified by running `npm run train`, `npm run evaluate`, `npm test` (30/30), live rehearsals, replay checks, HTTP security tests, and the 1,000-op load generator.
