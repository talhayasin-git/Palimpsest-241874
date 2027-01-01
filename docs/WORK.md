# Engineering board and work record

Talha Yasin, 241874, owns this project. This is a retrospective local board. The work below was AI-assisted. External approval and an independent human usability session have not been recorded.

| Story | User outcome and acceptance test | Depends on | Owner | Review state |
|---|---|---|---|---|
| ARC-00 | Archivist can recover the starter. Compare all 39 files to the ZIP, normalising line endings. | supplied input | TY | Verified, baseline 68f6088 |
| ARC-01 | Curator sees patches spent immediately. Historian freezes a version, follows a superseded record and exports it. | ARC-00 and inherited d517ed6 | TY | Local review, 93abf9f |
| ARC-02 | Examiner retries without a duplicate. Race two first writes and publish via three desks. | ARC-01 | TY | Measured, 1aa9347 |
| ARC-03 | Panel verifies minima independently and restores the publication. Compare all first decisions, restore v7, remove runtime npm. | ARC-02 | TY | Automated checks, 4e9c373 |
| ARC-04 | Operator can reproduce the release from the archive and view the board. | ARC-03 | TY | Package review, v1.1.0-exam |
| ARC-05 | Second reader can locate old L3 and explain why it changed. Obtain a human repeat observation and approval. | ARC-01 | TY + reviewer | Open |

## Review trail

Local branch feature/hearing-audit started from d517ed6. ARC-01 moved from the historical-view issue through the versioned read and export fix, then into ARC-02 browser checks. See evidence/review-request.txt, evidence/tests.xml, evidence/browser.json, evidence/integration.json and evidence/release.json. The local integration review is recorded here. No hosted PR number or independent approval is claimed.

Definition of done: satisfy the story with validated inputs and accessible role controls, check expected results independently, run formatting, types, tests, dependency and container checks, review changes, rehearse on a clean database, verify release and history, then require protected approval for external promotion.

| Input | Prior behaviour or risk | Decision, observed result and repeat check |
|---|---|---|
| Flood open, authorise T4, before record | Patch inventory computed from completed results only | Include pending ID. N1 and O1 are consumed at v2. See integration.cjs. |
| T4=yes at v3, opposite at v4, view /v/3/lab | Plan and manual checks could read live evidence | Pin all requests to the displayed cut. Browser journey 3 sees yes rev 1 and correction link. |
| Flood budget 4 | Cheapest first action used optimal continuation | Recurse greedily at every child. Worst residual 36, versus 25 after T3 with optimal continuation. See independent.test.cjs. |
| Concurrent opens on a new name | No existing row available to lock | Take transaction advisory lock first. API race yields one 201, one 409, one entry. |
| Read v0, commit v1, delayed v0 fill | Invalidating a single live key can lose a race | Include authoritative version in live key. Read sequence miss, hit, v1 miss. |
| Supply Ash export with Flood environment | Replay could use current process collection | Load embedded opening before importing domain. Replay at v7 reports Conflict, v8 Affirmed. |
| Runtime scan on measured image | Build-tool dependencies present in production image | Remove npm from runtime stage. Retain package management in builder, rerun scan and authenticated rehearsal. |

## Decisions and AI verification

1. Keep disputed boxes as a set of box IDs. Counting failed cards separately would reject two disagreements from a single bad box. Test 9 checks this archival assumption. Revisit only if the catalogue contract changes.
2. Store exact survivor identity in the policy memo. Equal-sized groups can answer differently. The independent 7,770-node reference agrees at all first actions. For wider inputs reconsider materialised worlds and use compressed groups with multiplicities.
3. Confirm current version in PostgreSQL before Redis. A Redis-only latest pointer risks serving stale evidence after an interrupted invalidation. The cold/warm sequence and no-cache test support the extra query. Reconsider if measured database saturation warrants a different consistent read path.
4. Preserve immutable physical keys independently of transcription. Identical words can have different patch observations. The opening has 32 arrangements and four transcriptions. Revisit only if the archive stops identifying individual strips.

Codex assisted with requirements mapping, implementation, browser automation, testing, release operations, analysis and this report. The suggested initial greedy comparison was rejected after tracing its optimal children. The corrected result is tested. A browser assertion initially used the wrong punctuation. Comparing the recorded accessibility output to the page identified the mismatch. The repeated four-journey suite passed. The scan identified package-manager dependencies and prompted the runtime change.

## Usability checks

An inspection of the earlier UI found that a reader had to scan separate journal lines for the old answer and the correction. The revised version links the old event directly to its superseding version and shows the operator and reason. The automated repeat found the link and preserved the old reading across navigation. This is a browser test. For the open human check, ask an independent reader to find the original L3, who changed it and why without hints. Record elapsed time, errors, feedback, any redesign and repeat observation.

To reproduce the correction, load Ash v7, explain why all pairs of observations remain possible, then visit v8 and trace the changed command. In a fresh Flood folio, compare T6 and T4, predict a blank and verify the patches before recording. For a change, edit a copied test price or slot, restart in a separate database, rerun the independent checker and explain differences in admissibility versus the policy.

## Local release acceptance

The two release tags share identical src, web and data trees. The first scanner run reported 49 high or critical findings including 36 fixable entries in npm tooling. The runtime recheck reported eleven high and one critical finding without fixed versions. A critical finding is still a risk. The lab is isolated and public promotion is not approved. The dependency audit has three moderate entries. Rebuild with a patched base and rescan before wider use.

Both images were pushed only to the private loopback registry. The final digest was used first in the restored environment and then on the two-replica lab. The original publication, including all seven journal entries, matched in both. Each also produced a fresh v7 via authenticated actions. The hosted workflow and its protected approvals are configured in source but not executed here.


## Screenshot review

In the first 1366-pixel run the strip labels were pale against the parchment and a sixth tile wrapped to the next line. The desk patch sets dark text and one desktop column per slot. A Chrome assertion now verifies that all six strips fit on the same row and that their text uses the intended colour. The fresh mobile hearing was published at v7 and downloaded through the historian console. The report shows the captured screens from both collections and the recorded incident window.
