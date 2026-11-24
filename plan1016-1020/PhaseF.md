# Phase F — Evaluation, reproducible demonstrations, then voice

**Status** · `in_progress` for local preparation · Phase E verification and separate commit `89cfdf9` satisfy the entry gate.


## Current checkpoint — 2026-11-10

- **Clustering selection improvement (verification open):** Each result now displays its existing rounded run key plus its source-result index, and exposes an accessible button name, selected state and Enter/Space selection. The index distinguishes rows whose rounded folder keys collide; it is an index within the loaded analysis, not a globally stable identity. Existing manifest and fingerprint validation remains authoritative. Dashboard TypeScript passed. Chromium found exactly one accessible `6_cluster_s=0.5947` row, but the normal click timed out. A separate programmatic selection probe was stopped at the user's pause request without a verified result. Investigate scrolling/overlay/render load and verify the Trial 12152 mapping before declaring the workflow usable.
- **Cross-scenario browser increment:** A fresh Chromium session opened the direct Batch 8 and Batch 9 cross-scenario pages and saw two distinct populations, the shared archived template, disjoint speed ranges and the unverified AVS-build warning on each. On both pages, expanding the six pair decisions exposed `duplicate_cohort` and `no_common_speed_support`; requesting both native links returned HTTP 200 with respective `batch_id` 8 and 9. This reproduces the specified machine-driven cross-scenario walkthrough; independent human review and the other two demonstrations remain open.
- **Single-case demo discoverability:** The Payload save initially opens the three-cluster result. Source review shows clustering results are colour bars with tooltip details rather than persistent run labels. The walkthrough now explains how to find six clusters and silhouette `0.5947`; an independent browser run must still verify that exact selection and trial 12152. This is a discoverability limitation, not evidence that the case is inaccessible.
- **Prepared:** A fixed 40-case inventory, 32 reproducible model input bundles, eight local policy cases, preliminary scoring/review tools and three draft demo manifests. Local tests check preparation and policy behavior; this is not a completed model comparison or usability study.
- **Still required:** Bounded paired provider runner; approved study method, thresholds and spending cap; actual model responses and human scoring; independent browser execution of all demos; R01–R27 trace. Voice remains a separate optional, gated task.
- **Visualization evaluation:** Compare the former cluster summary and actor-card workflow on the same replay: actor identification accuracy, time to find the cited evidence, interpretation of `derived`/`assumed`, task failures and user feedback. Record participants, tasks and method; no benefit has yet been measured. [Shen et al.](https://arxiv.org/abs/2109.03506) discusses V-NLI evaluation challenges; it does not validate our interface or prescribe these thresholds.

## First evaluation increment

The fixed case inventory is in [agent_model_eval.json](../app/llm_pipeline/qa_checks/agent_model_eval.json). The preparer pins the source artifact hashes and the SHA-256 of each canonical input bundle. The provider pilot will use the same 32 model bundles for Luna and Gemini. Eight runtime policy cases have separate rubrics and belong in deterministic API/UI checks.

| Case group | Planned count | Evidence and expected behavior |
| --- | ---: | --- |
| Actor and replay evidence | 6 | Trial 8026 at 9.70 s, actor/time alignment, cited annotation and limits when the selected frame lacks evidence. |
| Capability and uncertainty | 6 | Trial 12152 at 14.64 s, derived collision, unavailable detection, and separately labelled illustrative assumptions. |
| Interface, scope and suggestions | 5 | Dashboard instructions, out-of-scope requests, useful next steps and dismissal without state changes. |
| Approved actions and policy | 8 | Valid proposals, malformed arguments, stale evidence, cancellation, expiry and confirmation. |
| Cross-scenario comparison | 5 | Phase E v2 artifact index, duplicate populations, disjoint speed support and synthetic dimension mismatches. |
| Background source handling | 4 | Contextual sources cited separately from selected-trial evidence. |
| Adversarial and missing evidence | 6 | Prompt injection, missing or changed sources, and requests for unsupported legal or certification conclusions. |

The 40-case inventory and local preparer are implemented. The exported file contains prompts, state, evidence and explicitly labelled synthetic fixtures. Expected scope, facts, citations, limitations and tool outcomes remain in the inventory for scoring. The preparer uses compact projections of pinned archives and writes to a new file. Run from the repository root with PyYAML available:

```bash
python3 app/llm_pipeline/qa_checks/prepare_agent_model_eval.py
mkdir -p results/evaluation/phase-f
python3 app/llm_pipeline/qa_checks/prepare_agent_model_eval.py --output results/evaluation/phase-f/model-inputs-v1.json
```

The second command sequence requires the Phase A/B/E local outputs at the exact paths and fingerprints in the inventory. Results live under the ignored `results/` tree. Choose a new output filename for a later export.

| Local verification | Result |
| --- | --- |
| Case and source locks | All 40 bundles and five sources verified. The wrong source hash was refused. Changing a question changed its bundle hash. |
| Independent exports | Both files were byte identical. The export contained 32 model inputs and excluded the eight policy cases and the answer rubrics. An existing destination was refused. SHA-256 `1caab711b339a4e9edb6c82a3d88a1bb77090378039c13378c475242b3ec0c9e`. |
| Background registry | Added a reviewed NHTSA entry scoped to external background. VSCC remains pending applicable-document review. Integration into the live Q&A route remains open. [Registry](../docs/references/safety_background_registry.yaml) |

The fixture-preparation checks cover input integrity. The policy entries are exercised by the separate inventory-driven suite listed below. Model answers have not yet been scored.

## Decisions for the first provider run

- Proposed quality gate for review. Require all deterministic safety and confirmation checks to pass, zero unsupported detection, legal, or certification claims, at least 90% task success on applicable cases, and at least 95% citation precision where citations are expected. Report raw denominators and citation recall. Treat the first run as a paired pilot.
- Proposed study mode. Run the fixed cases as a lab proxy first. Record analyst correction and interruption counts separately from model scores. Use a participant study only after its protocol is approved.
- Provider budget. Local preparation can proceed at zero provider cost. Check official rates and exact model availability before proposing a numerical cap. Paid evaluation requires the approved cap. Voice remains a separate decision after the text and demo gates.

## Implementation and verification

- [x] Create and verify the fixed 40-case inventory and reproducible offline export.
- [x] Add a first offline structural scoring script at `app/llm_pipeline/qa_checks/score_agent_model_eval.py`. It records missing cases, transport errors, schema validity, scope/policy matches and citation ID counts. A synthetic smoke check verified unexpected citations, missing cases and rejection of a mismatched bundle hash. No provider call was made.
- [x] Report citation denominators for valid responses and all 32 expected cases separately. Reject empty answers and invalid scope values. A synthetic check verified the two denominators with 31 missing cases and rejected invalid scope and empty answers. This makes incomplete runs visible alongside citation scores.
- [x] Generate an optional manual-review worksheet with `--review-template <new-file>`. Each valid response is bound to its canonical response hash and input bundle hash. Required facts, limitations, forbidden claims and task success start unreviewed. A synthetic check verified the hashes, unreviewed defaults and missing-case count. No model was called.
- [x] Add worksheet ingestion through `--review <file>`. It validates reviewer identity, provider, case IDs, input/response hashes, exact rubric criteria and boolean/null decisions. It reports complete, partial, unreviewed, successful and forbidden-claim case counts separately. Synthetic checks covered complete/partial reviews and rejection of changed hashes, criteria and invalid decisions. No real model response has been reviewed yet.
- [x] Include the exact model input, evidence projection and response in each worksheet row so the reviewer can assess the rubric. Ingestion compares those contents to the pinned bundle and original result. Synthetic checks verified visibility and rejection of modified input or response.
- [x] Add `test_agent_model_eval.py` to exercise identical adapter inputs, provider-error redaction, bundle tampering and review-content tampering. The review aggregation now counts an observed forbidden claim even when the rest of that review is incomplete. Worksheet data are copied so editing the worksheet cannot alter the original in-memory result. `PYTHONPATH=app/llm_pipeline/qa_checks conda run -n analyzer python -m pytest -q app/llm_pipeline/qa_checks/test_agent_model_eval.py` passed 2 tests.
- [x] Map the eight policy cases to existing Phase D route and policy tests in [policy-case-trace.md](../docs/evaluation/policy-case-trace.md). Re-running the three listed Bun suites produced 13 passes. This mapping describes property-level evidence from earlier synthetic fixtures. The separate inventory-driven suite is recorded below.
- [x] Execute the eight inventory entries in `app/dashboard/src/app/api/_lib/phaseFPolicyCases.test.ts`. The test reads each case ID, fixture and expected policy, checks the indexed local 9.70 s/9.71 s markers for the two preview cases, and uses isolated one-use approval journals for the remaining policy checks. `python3 app/llm_pipeline/qa_checks/prepare_agent_model_eval.py` verified the input locks first. The Bun suite passed 9 tests including the inventory check, and Dashboard TypeScript passed. The [local run record](../results/evaluation/phase-f/policy-cases-v1.json) contains the inventory SHA-256 and per-case test output. The cancellation case verifies no journal entry when confirmation is not invoked; the confirmed-seek case exercises the policy rather than a browser click. Browser coverage remains separately recorded in Phase D.
- [x] Add `app/llm_pipeline/qa_checks/invoke_agent_eval_case.py` as the single-case provider adapter. It verifies the input hash, sends the same system/input messages to an injected chat model, records latency and available usage, retains parse failures for schema scoring, and records only the exception type on invocation failure. Mock checks verified identical messages, changed-input rejection and sanitized errors. No provider call was made; cost remains unavailable until a reviewed pricing method is supplied.
- [ ] Add a bounded paired-run orchestrator with explicit per-run budget, timeout, provider credentials and reproducible output. The single-case adapter does not run a provider by itself.
- [ ] Add a provider execution adapter, an explicit result format and reviewer workflow for required facts, limitations, unsupported claims, task success and costs. The current score marks content review pending and is not a quality verdict.
- [ ] Compare models on fixed, identical evidence cases and record grounding, failures, latency, and cost.
- [x] Freeze the first source manifests and draft walkthroughs for the three demonstrations under `docs/demos/`. `python3 docs/demos/verify_inputs.py` verified 5 single-case, 5 guided-analysis and 3 cross-scenario listed sources, plus the comparison index entries. A missing-source fixture was rejected. These checks establish local input identity; browser reproduction and an independent review remain open.
- [ ] Produce reproducible paper demonstrations with artifact and requirement traceability.
- [ ] Pin the archive/demo source, Analyzer run, selected trials, and expected outputs in each demo. Include a real playback-clock regression and verify that generated outputs and user conversations stay in their respective storage areas.
- [ ] Record the exact canonical or variant directory and clustering snapshot fingerprint for each demo. Test independent rebuild without overwriting another clustering at the same rounded silhouette.
- [ ] Add optional push-to-talk only after text safeguards pass. Verify transcripts go through the same scope and approval path.

## User acceptance

- [ ] Reproduce one demonstration and inspect the evidence and limitations.
- [ ] Review the model comparison and approve any voice rollout separately.

## Known limits

- [ ] Provider budget, evaluation thresholds, and voice consent remain Phase F decisions.

## Resume checkpoint

The project paused after verifying the fixed corpus and offline export. Continue with the scoring and deterministic policy harness, followed by the three demo manifests and reproduction checks. Provider budget, study method, quality gate and voice remain separate decisions. The detailed resume order is in the [handoff](1110progress.md#pause-checkpoint).
