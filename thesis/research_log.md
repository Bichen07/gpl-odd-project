# Thesis research log

[Writing plan](README.md) · [Literature](literature.md) · [Implementation stages](../plan1016-1020/Implementation_Plan.md)

## 2026-12-17 · Scope and evidence for the advisor meeting

**Current decision.** The author chose evidence-grounded visual analytics as the main contribution. The proposed study tests whether reviewers can check claims across individual trials, matched pairs and clusters. Insurance-rule applicability and conditional avoidance are application tasks. Stage 0 remains open. The new review workflow and participant study await approval. [Project status](../plan1016-1020/Current_Progress.md)

### Evidence available for writing

| Observation | What it supports | Where to check |
|---|---|---|
| C0 contains 18 collision KPI cases among 904 trials. Its medoid 8026 passed. Member 7021 provides an exception. | An individual example can hide variation within a cluster. Use this as the opening case. | [Count](../results/batch8/3_cluster_s=0.8032/cluster0/trial8026_medoid/processed/context_cluster.md) · [Case comparison](../plan1016-1020/research/Dashboard_Analysis.md) |
| Trial 7342 has an acceleration annotation at 3.50 s, a stationary sample at 3.80 s and visible motion at 3.90 s. | Ask whether a timestamp denotes a label, sampled motion or a command. The command time remains unknown. | [Timing and geometry audit](../plan1016-1020/evidence/Batch8_Audit.md) |
| In the six Batch 8 YAMLs, four use descriptions only, one mixes formats and one uses agent notes only. Trial 7342 has eight events, eleven notes and zero shared descriptions. The audited reader drops those eight events. | A compatibility failure can remove evidence before a reviewer sees it. Test the same trial through downstream readers. | [Compatibility audit](../plan1016-1020/evidence/Compatibility_Audit.md) · [Reader](../app/llm_pipeline/python/llm_pipeline/cluster_cards.py#L55) |
| The archived geometry check accepted 3,000 of 3,869 Batch 8 records and 2,008 of 2,980 Batch 9 records. All 75 paired Batch 7 candidates failed actor matching. | These counts describe candidates for replay. Each assessment still needs its own evidence checks. | [Cohort definitions and exclusions](../plan1016-1020/evidence/Batch_Selection.md) |

**Rechecked for this entry.** Inspected the stored C0 count and counted timeline fields across the six single-trial YAMLs under `results/batch8/3_cluster_s=0.8032/cluster*/trial*/output/trial*_analysis.yaml`. The SHA-256 digests for 7342 and 7021 match the [audit record](../plan1016-1020/evidence/Batch8_Audit.md). The geometry, playback and compatibility results above come from the linked audits. Reviewer accuracy remains unmeasured.

### Proposed test and stopping point

Hold wording, facts and evidence availability constant. Compare manual navigation with direct links on distinct, matched encounters. Counterbalance display order. For each reviewer and display, average the correct-response rates for supported, contradicted and unresolved reference claims. Report the paired difference with uncertainty, correct-response time and confident acceptance of false claims. Evaluate wording separately. [Evaluation plan](../plan1016-1020/Implementation_Plan.md#stage-7-freeze-the-evaluation-and-finish-the-thesis)

- [ ] **Advisor decision** · Is a within-family result sufficient? If transfer is needed, reserve eligible unseen Batch 9 groups before tuning.
- [ ] **Feasibility** · Confirm independent annotators, participant recruitment, study review requirements, deadline and budget. The proposed 12-record pilot concerns annotation workload. Participant count remains open.
- [ ] **First implementation decision** · Confirm the Stage 1 source and reader checks. Keep all six inspected examples in development.
- [ ] **Writing milestone** · After the pilot, freeze labels, group partitions, exclusions, display comparison and minimum useful effect. Report null or adverse results alongside improvements.

For each new entry record the date, question, source version, check performed, observation, limitation and chapter affected. Refer to the original evidence file for raw measurements.
