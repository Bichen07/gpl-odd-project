# Reproducibility and compatibility checks

17 December 2026 · [Current status](../Current_Progress.md) · [Historical results](../archive/Phase_A-F_History.md)

The checkout had local changes on top of `20497ea`. These results refer to the inspected working tree. Checks used existing inputs, with no model call, simulation, database write or regeneration.

**B → pair and cluster summaries.** The [current prompt](../../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) requests agent notes and excludes a shared description. The Replayer reads notes. The [medoid reader](../../app/llm_pipeline/python/llm_pipeline/cluster_cards.py#L55) still requires a description. The six local files comprise four description-only trials, mixed 7021 and notes-only 7342. Calling the reader on C2 returned `timeline: n/a` despite eight events. [Pair and cluster assembly](../../app/llm_pipeline/python/llm_pipeline/split_analysis.py#L1098) and [label review](../../app/llm_pipeline/python/llm_pipeline/cluster_label_reviewer.py#L135) reuse this reader. The risk applies when assembling new text. Numerical assignments and saved reports remain unchanged.

**A/B → F reproducibility.** Both original verification commands failed on missing paths. Four unique inputs matched their saved SHA-256 at new paths. Under the respective Batch 8 cluster directories these are the changes.

| Trial | Old relative location | Verified current location |
|---|---|---|
| 8026, three clusters, C0 | `processed/action_annotations.yaml` | `trial8026_medoid/processed/action_annotations.yaml` |
| 12152, six clusters at 0.5947, C1 | `trial_12152/` | `trial12152_medoid/` for `raw/trajectory.csv`, `processed/capability.yaml` and `processed/visibility.yaml` |

The [demo verifier](../../docs/demos/verify_inputs.py) has 2/5 single-case, 4/5 guided and 3/3 cross-scenario source paths valid as written. The seven artifacts in the v2 comparison index all matched. Two of five [evaluation sources](../../app/llm_pipeline/qa_checks/agent_model_eval.json) have stale paths. The [preparer](../../app/llm_pipeline/qa_checks/prepare_agent_model_eval.py) checks all sources before exporting anything, so the standard export stops even for unaffected questions.

**Small recovery experiment.** For each missing manifest entry, search Batch 8 by basename and exact expected SHA-256. Require one match. Redirect only those four file reads in memory, leaving the original logical source names in the bundles. Call `materialize`, compare each `bundle_sha256` with the inventory, then serialize the model lane using the preparer's canonical format and trailing newline. All 40 fingerprints matched and the 32-input export reproduced the [historical digest](../archive/Phase_A-F_History.md#phase-f) `1caab711b339a4e9edb6c82a3d88a1bb77090378039c13378c475242b3ec0c9e`. As a control, substituting current paths in an in-memory inventory changed 14 of 32 model fingerprints. Preserve v1 identities or explicitly version a new inventory. This experiment did not repair the default commands.

**Regression evidence.** 32 Analyzer tests, 32 Dashboard state, clock, Q&A and policy tests, and 7 Replayer text tests passed. The [policy trace](../../docs/evaluation/policy-case-trace.md) predates the [inventory runner](../../app/dashboard/src/app/api/_lib/phaseFPolicyCases.test.ts). The latter passed its inventory check and eight policy cases in this review. These checks do not measure user comprehension, provider performance or legal correctness.

Commands run from the repository root, with the Analyzer environment for pytest. The first two reproduce the original failures.

```bash
python3 -B docs/demos/verify_inputs.py
python3 -B app/llm_pipeline/qa_checks/prepare_agent_model_eval.py
PYTHONPATH=app/llm_pipeline/python:app/analyzer/src python3 -B -c 'from pathlib import Path; from llm_pipeline.cluster_cards import medoid_card_block; print(medoid_card_block(Path("results/batch8/3_cluster_s=0.8032/cluster2")))'
PYTHONPATH=app/analyzer/src:app/llm_pipeline/python python -B -m pytest -q -p no:cacheprovider app/analyzer/src/tests/test_{phase_a_inputs,scenario_comparison,conditional_analysis,visibility_analysis,capability_analysis}.py
cd app/dashboard
bun test src/app/_shared/utils/{analysisState,guidedQa,replayerClock}.test.ts src/app/api/odd-chat/agentPreview.test.ts src/app/api/_lib/{replayerApproval,phaseDApproval.integration,phaseFPolicyCases}.test.ts
bun test src/app/replayer/replayCardText.test.ts
```
