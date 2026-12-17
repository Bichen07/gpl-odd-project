# Current progress

17 December 2026 · [Index](README.md) · [Research roadmap](Research_Roadmap.md)

**Decided.** The author selected evidence-grounded visual analytics as the thesis focus. Liability and avoidability are application cases. Compatibility with downstream readers belongs in the first single-trial milestone. Approval covers documentation and research. Software implementation is pending.

## What we verified

| Work product | Evidence and limits |
|---|---|
| Batch selection | [Three-batch audit](./evidence/Batch_Selection.md). The existing geometry reader accepted 3,000 Batch 8 and 2,008 Batch 9 trials. All 75 Batch 7 ITRI candidates with both files failed actor matching. These checks establish candidate replay coverage only. |
| Single-trial formats | [Six saved records](evidence/Batch8_Audit.md) include four legacy, one mixed and one notes-only trial. C2's eight events disappear from the Python medoid card. Existing numerical partitions are unaffected. |
| Trajectory descriptions | [Lin comparison and recent studies](./research/Trajectory_Descriptions.md). [Read-only timing check](./evidence/Batch8_Audit.md), section 7. All six first CuttingIn acceleration labels occur at zero recorded speed. No replacement detector has been validated. |
| Data quality | The same poses can change from contact to separation under different dimensions. The archive has no run-bound proof of the controller's motive. |
| Analysis panel | [Source and data audit](research/Dashboard_Analysis.md). C0 has 18 failures among 904 members despite a safe medoid. C0–C2 compares 12827 with 8004. A quoted 8.20 s refers to the medoid. Keep the member's 8.30 s field separate. |
| Evaluation assets | [Earlier December checks](evidence/Compatibility_Audit.md) recorded 71 passing focused tests. Two verification commands still fail on moved inputs. Four hash-matched files recovered all 40 bundle fingerprints in memory. No permanent repair was made. |
| Historical records | [Phase history](archive/Phase_A-F_History.md) preserves acceptance scope, negative examples, test conditions and the R01–R27 mapping. The October documents remain original. |

## Next review

**Stage 0 is open for discussion.** The [implementation plan](./Implementation_Plan.md) replaces the earlier milestone list. Confirm the scope of the transfer claim, available reviewers, study approval process, deadline and cost ceiling. The proposed next authorization covers Stage 1 only. Preserve original results and test the six archived fixtures before changing generation.

| Review | Evidence or outcome | Pending decision |
|---|---|---|
| Scope and sequencing | [Batch eligibility](./evidence/Batch_Selection.md) and [trajectory timing](./evidence/Batch8_Audit.md) | Use Batch 8 for development and reserve verified Batch 9 groups for measured transfer. Recover Batch 7 only if needed. Decide whether signals are required. |

At each subsequent review add the stage, artifact version, failed examples, decision and the next authorized action here. Keep proposed dates and [future work](./future_work/Future_Work.md) separate from completed results.
