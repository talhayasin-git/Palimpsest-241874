# Archival notes | Talha Yasin, 241874

## What the records establish

The strongest early reading is an affirmation. Its lead does not settle the case. At Flood v1 the best denial and affirmation are both legal. The archive counts physical identities before merging equal text. The denial places N after D in Dawn, the affirmation puts I there. The strongest witnesses, changed seams, scores and model bands are in evidence/evaluation.json. Inspect a strip to see its cards and tests, then use Jump to opposing reading to pin the original and mark differing cells in words.

| Flood cut | Physical | Texts | D | A | Pairs | Credits | Best action |
|---|---:|---:|---:|---:|---:|---:|---|
| 1 opened |32|4|16|16|256|4|T6|
| 3 T4 yes |8|2|4|4|16|3|T9|
| 5 T5 no |4|1|0|4|0|1|STOP|
| 7 published |4|1|0|4|0|1|immutable|

The prescribed rehearsal deliberately uses a different path from the minimax recommendation. T4 says N shares O's row. T5 says Q does not. Together they force Q and N apart. Neither alone suffices. If T4 were blank there would be 12 denials and four affirmations. If T5 were blank there would be four of each. Both cases spend three credits. N1 and O1 are consumed on authorisation at v2, Q1 and O2 at v4. This excludes T2 and T1 respectively. See the patches array at every cut in evidence/flood-audit.json.

Ash v7 has no witness. L1 and the fixed upper-Q card place I with Q, so N belongs in Dusk. L2 puts H there too. G must therefore share Dawn with Q, contrary to L3=no. Each single reading leaves two worlds and each pair one. The triple is the minimum conflict core. Dropping any one restores consistency and L1 wins the lexical tie. Withdrawal is a hypothetical repair, distinct from identifying the whole inconsistent set. At v8 the examiner recorded "Second reading of the archived image." L3 changed to yes at revision 2. The corrected record has one affirmation and L1 alone suffices. Credits stay at zero and N1, H1 and Q1 remain spent. Publication is v10. All subsets and both withdrawal and retained counts are in evidence/ash-audit.json.

## Logic a second reader can check

The service fills rows in order. The checker fills columns in alternating rows with its own orientation, adjacency and predicate logic. It reads the supplied opening JSON and reconstructs the active readings from commands. It does not import the ranking or service modules. It enumerates every subset by bit mask, sorts on size and identifier list, and reports counts and supporting keys. Opposite count zero with a nonempty supporting set proves a decisive result. Zero survivors instead means conflict. Opening inconsistency admits no repair by withdrawal. Empty proof is possible when the opening catalogue forces a conclusion. For replay, scripts/replay.cjs also checks the transition order, actor, snapshots and entire final view, reporting the earliest observed mismatch.

## Planning

The memo key includes exact surviving indices, available probe mask, credits and blank eligibility. STOP preserves D times A at zero cost. A legal action removes all intersecting patches. For each nonempty child use its recursively preferred triple. Take the maximum worst, probability-weighted mean residual pairs, and price plus probability-weighted future cost. Compare expectations within 1e-9 and prefer STOP then ASCII identifiers. A conflict suspends planning. The independent tree recurses without memoization and independently generates the candidates. Check both budgets using node scripts/policy-check.cjs 2 and node scripts/policy-check.cjs 4.

T6 costs one, consumes W1 and leaves three credits. Yes retains 20 arrangements, no 12 and blank 32. Probabilities are .5, .3 and .2. Continue with T9, T9 and T4 respectively. The child worst values are 6, 0 and 0. Expected pairs are .5 x .768 = .384. Cost is 1 + .5 x 3 + .3 x 1.4 + .2 x 2.75 = 3.47. Cheapest-first chooses T3 and has worst 36, expectation 10.8796 and expected cost 4. Its later steps are greedy too.

Run node scripts/patch-study.cjs. T4 and T9 both cost one and have worst 9. With N1 shared by T4 and T2, T4 has expected pairs 1.4412 versus T9 at 1.1712. Giving T4 a separate patch lowers its expectation to .6912 while its 8/24 split stays fixed. The future availability of T2 reverses the preference even though T9 still splits 16/16.

## Seam model

The archive contains 120 batches of 18. Fit on 1-75, choose by mean squared probability error on 76-90, refit on 1-90, evaluate once on 91-120. Constant prevalence estimates a no-feature baseline. Logistic regression fits additive log odds. Pairwise products in the regularised third method can capture a fibre effect that varies with ink, but dev loss increased. The same scaled readings are used in both orientations. Every valid unseen combination receives a continuous prediction. The model record includes the training input digest, parameter arrays, optimiser, ordering, transformations and deterministic command. The HTTP test recalculates all ten seams from returned measurements to 1e-12. Calibration bands for all three refits use floor(5p), capped at 4.

Rank by summed natural log of probabilities clipped to [1e-9, 1-1e-9]. Exact ties use physical key order. Stabilise weights by subtracting the maximum score. No numeric weight is defined for conflict. Adjacent seams reuse the middle strip, so dependence can exaggerate support. Under constant prevalence every world has equal seam count and score. The opening denial weight becomes .5, while admissibility, explanations, opposing pairs, policy and verdict are unchanged.

## Interface and data ownership

NestJS owns validated actions, the transaction and authoritative journal. Context passes the selected snapshot, account and request functions. Redux holds private pins, selected strip and temporary allowance. Controlled forms and board state belong to a browser draft. Witness changes and seam comparisons derive from the same version. Live polling runs every four seconds. Historical routes include /v/N and disable writes. Login retains a deep link and logout clears private state. Journal entries link superseded readings to the correction and reason. A failed response can be retried with the identical key. Use the ledger to export a frozen evidence package or print the finding.
