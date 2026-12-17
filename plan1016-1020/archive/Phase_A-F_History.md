# Engineering history and reusable evidence

17 December 2026 · [Roadmap](../Research_Roadmap.md) · [Current checks](../evidence/Compatibility_Audit.md) · [Deferred questions](../future_work/Future_Work.md)

A–F here refer to historical implementation phases. The thesis uses a different distinction between its primary question and two applications. The dates and results below refer to the original tests unless a December check is explicitly identified. None of the old checklists is a release or graduation requirement.

## Source preservation

The [16/20 October notes](meetings/1016-1020meeting.md), [27 October discussion](meetings/1027meeting.md), [meeting plan](meetings/1016-1020meeting_plan.md) and [implementation plan](meetings/1016-1020implement_plan.md) are byte-preserved originals. The old implementation plan refers to retired file names. Use the sections below for current destinations. To inspect the original linked tree including all superseded instructions, use Git snapshot `20497ea9aca467be18cc9504f8b4c38c6de511c3`. For example, `git show 20497ea:plan1016-1020/PhaseB.md`. The [ISO PDF](../ISO%2034502-2022.pdf) remains a local, Git-ignored reference.

| Earlier files | What survived and where |
|---|---|
| PhaseA–F, PhaseA_evidence_inputs | Historical evidence below, including the perception example and conflicting trials |
| CollisionAssessment_Review, SelectedTrial_BEV_Plan, LiabilityAttribution_Plan, CollisionTypeRetrieval_Plan | Phase B case register, [law and sources](../research/Evidence_and_Liability.md), [applications](../research/Application_Cases.md) and the research leads below |
| CursorPlan_LiabilityAttribution, PhaseTemplate | Retired brief and form. Retain source, expected result, observed result, failure and unresolved assumptions for each future check |
| current_progress and legacy plan audit | [Current status](../Current_Progress.md) and [compatibility checks](../evidence/Compatibility_Audit.md) |

## Original requirements

The [original notes](meetings/1016-1020meeting.md#part-iii--complete-numbered-chinese-original-notes) and [R01–R27 mapping](meetings/1016-1020implement_plan.md#15-exact-r01r27-trace) remain useful for traceability. Agreed research direction and proposed treatment by purpose follows. A partial use does not close the full requirement.

| Purpose | Original requirements | Limit |
|---|---|---|
| Main study | R01–03, R19–20, R24–25 | Agent actions, quantitative evidence, human verification and a reproducible comparison. Narrow R24 to support for individual claims. |
| Evidence constraints | R05–10, R12, R16, R21, R26 | Retain uncertainty, identity, source scope and comparability. Missing telemetry stays missing. |
| Optional diagnostics | R15, R27 | Compare a deterministic template, the current output and constrained wording. Change model only with evidence and task held fixed. |
| Existing infrastructure | R04, R11, R13–14, R17–18 | Preserve functions and safety tests. No new conversational or agent study required. |
| Future research | R22–23 | Voice and construction of high-dimensional boundaries. Existing boundary pairs can still supply contrast cases. |

## Phase A

**Archived capability evidence · 7 November · `29098fa`.** Trial 12152, Batch 8, `6_cluster_s=0.5947`, C1. The [capability record](../../results/batch8/6_cluster_s=0.5947/cluster1/trial12152_medoid/processed/capability.yaml) derives contact at 14.64 s and Ego speed 2.419 m/s. Its verdict is `insufficient_data`. [Visibility](../../results/batch8/6_cluster_s=0.5947/cluster1/trial12152_medoid/processed/visibility.yaml) does not establish actual detection. The remote Trial 12152 refers to a different run. Preserve run identity even when trial numbers agree.

Use five statuses. **Recorded** means the producing system stored it. **Derived** requires inputs and a computation. **Configured** requires a matched run configuration. **Assumed** is a replaceable sensitivity setting. **Unavailable** marks missing evidence. An unavailable observation stays unavailable under an assumed profile.

The historical 12-condition study varied perfect versus 120°/40 m geometric view, 0.5/1.0 s response delay and 0/5.0/8.2 m/s² deceleration. The reference view had no eligible conflict trigger. Perfect perception triggered at 12.9 s. The indexed calculation yielded sampled overlaps at 14.2/14.5 s for 5.0 m/s² and 14.1/14.5 s for 8.2 m/s². Both zero-brake interventions missed under a changed fixed-heading path. The archive's 14.64 s event and modeled samples answer different questions. A target already in view on the first frame has an unknown entry time. A presumed field of view cannot supply measured response latency.

The old whole-cohort pass found zero sampled overlaps using simplified boxes despite failed trials. The [December geometry comparison](../evidence/Batch8_Audit.md) shows why eligibility now requires a reproduced baseline. Keep sensor capture, detection, track association, plan, command and actuator feedback as separate timestamps. The [input reader](../../app/analyzer/src/phase_a_inputs.py) is an experimental interface.

## Phase B

**Actor-local replay · 9 November · `5043b30`.** The earlier acceptance covered 15 Batch 8 medoid annotation files. At 9.70 s, 8026 showed CuttingIn at 4.45 m and a 2.25 s estimate. The associated labels were near miss and cut-in conflict. The old caption toggle and display duration have been superseded. A later six-cluster switch exposed a reused Pixi canvas problem. Keep the 3→6→3 navigation regression, a selected non-medoid and a missing-motion case. Historical archive coverage was 3,000/3,869. The December [panel audit](../research/Dashboard_Analysis.md) separates saved output from data coverage.

### Case register

| Historical observation | Regression or research use |
|---|---|
| 7342, source `esmini_9_1328.csv`, original SHA-256 `150d5ec3275ee427eb3182ff9cdfbc5f5b5bd8324770b3b210d9237eb08a4b9b`. Ego 5.17 × 2.20 m and CuttingIn 5.04 × 2.20 m. Contact 10.697 s. Under perfect perception, 0.5 s delay and 5 m/s², replacing the earlier assumed geometry changed trigger 9.30→9.10 s and stopping distance 3.29→3.04 m | Show source geometry and timestamp precision. Keep recorded slowdown at 8.20 s independent of the tested response. |
| The fixed 8.20–10.697 s axis decomposition for 7342 attributed about 2.25 m of lateral closure to CuttingIn and 0.11 m to Ego. Freezing either lateral component removed sampled contact. Earlier braking-grid success counts changed across versions | Separate displacement, modeled intervention, plausibility and duty. Never convert counts of successful actions or shares of motion into fault percentages. |
| November 27 offline parity for 7342 matched trajectory, actions, annotations and description, eight render times and six input frames across entry points. Paths and generated times needed normalization for capability and visibility | Retest parity under identical source, clock, rendering and prompt versions. Earlier two-call and later combined workflows have different inputs. |
| November 27 browser checks for 7752 preserved 12.120 s across two clusterings, including source-open failure recovery. Text and text plus three BEV frames both withheld a split. The image-assisted answer called a 3.4 m center gap lateral separation | Check metric meaning independently of a correct actor or timestamp. This single paired example cannot rank modalities. |
| 7708 had a failed KPI and a close approach at 11.10 s with insufficient geometry. 6991 had a 9.70 s near miss followed by verified contact at 10.511 s. 7021 belongs to C0 despite contact at 19.450 s | Never infer contact from the KPI alone. Preserve distinct events and allow exceptions to a cluster name. |
| 7342 moved from an earlier withheld share to an assigned output. 8036 and 7342 informed prompt revisions. A historical synthetic test accepted a correctly copied rear-impact branch despite a conflicting contact clue. Another controlled lane-entry fixture returned 100/0 | Reserve these for development. Validate role, predicate, exception and citation separately. A correct page and arithmetic do not establish applicability. |
| The 27 November browser matrix also covered Batch 7 trials 2952/2951 with unverified contact, Batch 9 contacts 10230 at 18.940 s and 10709 at 14.077 s, and 9072 with unavailable contact. All eight archive cases including 7752, 7708 and 7342 withheld shares at that checkpoint | This dated workflow supplies negative controls. Do not overwrite the latest results with these outcomes. |

The historical Explain acceptance recorded 14 requests at an estimated USD 0.0018733. A separate selected-trial test recorded four Gemini requests at USD 0.00218750. Inputs, providers and tasks differed. These records measure execution costs only. For original receipts see `CollisionAssessment_Review.md` §§10 and cited share, and `SelectedTrial_BEV_Plan.md` under earlier event-ID tests in the pinned snapshot.

## Phase C

**State-aware questions · `d676eec`.** The server checks selected trial, actor, playhead, run and evidence. Five scopes distinguish project evidence, interface/method, background, a proposal and unsupported requests. Reuse the 8026 question at 9.70 s, then switch saves and verify that the old reference is cleared. A historical single-model HTTP response established reachability only. Missing intent and detection remain valid answers.

## Phase D

**Approved actions · `9b89103`.** The lab policy covered eight server-selected tools and three confirmed effects. Verify an exact paused jump, a local evidence report and a collision window independently. For the historical 8026 fixture, 9.70 s is a verified marker and 9.71 s is unsupported. Cancel must preserve the clock. A confirmation is browser-bound, one-use and expires after 60 seconds. Changing evidence or run invalidates it. The three approved effects require zero provider calls. Shared deployment needs identity controls. See the [policy runner](../../app/dashboard/src/app/api/_lib/phaseFPolicyCases.test.ts).

## Phase E

**Cross-scenario comparison · `89cfdf9`.** The [v2 summary](../../results/scenario_comparisons/case2-case3-v2/cross_scenario_summary.json) deduplicated three Batch 8 runs. It recorded 3,869 trials with 1,771 collisions and 2,980 Batch 9 trials with 1,234 collisions. In that archive the scenario and map hashes matched. Speeds of 2.0000–3.9997 and 7.0013–13.9999 m/s had no common support. Re-clusterings were duplicate cohorts. No pair justified a pooled boundary. Batch 7's delay unit conflicted with the scenario definition. Retain these as eligibility tests. A shared vehicle name cannot establish an identical controller build.

## Phase F

**Evaluation infrastructure · partly complete.** The offline [inventory](../../app/llm_pipeline/qa_checks/agent_model_eval.json) has 6 replay, 6 capability, 5 interface, 8 policy, 5 cross-scenario, 4 background and 6 adversarial or missing-evidence cases. The [scorer](../../app/llm_pipeline/qa_checks/score_agent_model_eval.py) and human review worksheet are reusable. The three [demo manifests](../../docs/demos/README.md) cover a collision, a guided review and a cross-scenario comparison. See the [December hash experiment](../evidence/Compatibility_Audit.md) before trying to regenerate them.

No paired provider score, comprehension outcome or independent legal reference follows from the old structural checks. The proposed 90% task success and 95% citation precision were never approved study thresholds. Use a separately annotated review task and pilot estimates in the [roadmap](../Research_Roadmap.md).

## Source leads from the earlier rule review

The earlier Phase B review indexed 24 papers. These are retained as reading leads, grouped by question. Their original task descriptions are in the pinned Phase B table, lines 145–168. The present review did not re-evaluate all 24 papers. Use the [evidence review](../research/Evidence_and_Liability.md) for claims that inform this study.

**Rule decomposition and entailment** · [Chain of Logic (2024)](https://aclanthology.org/2024.findings-acl.159/) · [Connecting Symbolic Statutory Reasoning with Legal Information Extraction (2023)](https://aclanthology.org/2023.nllp-1.12/) · [ContractNLI (2021)](https://aclanthology.org/2021.findings-emnlp.164/) · [Faithful Chain-of-Thought Reasoning (2023)](https://arxiv.org/abs/2301.13379)

**Output structure and its limits** · [Grammar-Constrained Decoding (2023)](https://aclanthology.org/2023.emnlp-main.674/) · [JSONSchemaBench (2025)](https://arxiv.org/abs/2501.10868) · [StructureBench (2026)](https://ijcai.org/proceedings/2026/267)

**Citation support and unsupported conclusions** · [GopherCite (2022)](https://arxiv.org/abs/2203.11147) · [ALCE (2023)](https://aclanthology.org/2023.emnlp-main.398/) · [Hallucination-Free? (2024)](https://arxiv.org/abs/2405.20362)

**Reading tables and diagrams** · [Table Meets LLM (2024)](https://www.microsoft.com/en-us/research/uploads/prod/2023/12/wsdm24-SUC.pdf) · [DocVQA (2021)](https://arxiv.org/abs/2007.00398) · [DATER (2023)](https://arxiv.org/abs/2301.13808) · [Chain-of-Table (2024)](https://arxiv.org/abs/2401.04398)

**Retrieval, document length and evidence placement** · [LegalBench-RAG (2024)](https://arxiv.org/abs/2408.10343) · [Lost in the Middle (2023 preprint)](https://arxiv.org/abs/2307.03172) · [Retrieval Augmented Generation or Long-Context LLMs? (2024)](https://arxiv.org/abs/2407.16833) · [Long Context vs. RAG: An Evaluation and Revisits (2025)](https://arxiv.org/abs/2501.01880) · [Loong (2024)](https://aclanthology.org/2024.emnlp-main.322/)

**Order effects, correction and abstention** · [Large Language Models Are Not Robust Multiple Choice Selectors (2024)](https://arxiv.org/abs/2309.03882) · [Large Language Models Cannot Self-Correct Reasoning Yet (2024)](https://arxiv.org/abs/2310.01798) · [CRITIC (2024)](https://arxiv.org/abs/2305.11738) · [LLMs Cannot Find Reasoning Errors, but Can Correct Them Given the Error Location (2024)](https://aclanthology.org/2024.findings-acl.826/) · [Selective Question Answering under Domain Shift (2020)](https://aclanthology.org/2020.acl-main.503/)

## Archived synthetic perception input

The accepted local Phase A remains separate from this in-progress extension. The current reader does **not** calculate recorded-response timing or validate real ADS logs end-to-end. An event's producer, association and run identity must be independently audited; a hash verifies bytes, not truth. Never substitute simulator ground truth for perception output.

The existing `conditional-profile/v1` and `perception-profile/v1` formats remain supported by `phase_a_inputs.normalize_profile`; their original hashes and values are preserved. Only `conditional-profile/v1` is accepted by the existing counterfactual calculator. The demonstration profile's 120°, 40 m, 0.5/1 s and vehicle dimensions are assumptions.

For the experimental event reader, place both files in an evidence directory under `results/`. The following are **synthetic examples**, not evidence for trial 12152. Replace hashes with the actual SHA-256 values of the files. A sensor event is accepted only when the producing system is a perception pipeline and an actor-track association is explicitly provided. Independent verification of that association is still required.

`manifest.yaml`:

```yaml
schema_version: phase-a-evidence-manifest/v1
run_id: synthetic-run
trial_id: '123'
timebase: {id: simulation-clock, unit: s}
coordinate_frame: {id: map, length_unit: m, heading_unit: rad}
trajectory_sha256: '<sha256 of selected trajectory.csv>'
perception_events:
  path: events.jsonl
  sha256: '<sha256 of events.jsonl>'
actor_associations:
  path: association.json
  sha256: '<sha256 of association.json>'
```

`association.json`:

```json
{"schema_version":"actor-associations/v1","run_id":"synthetic-run","associations":[{"track_id":"track-1","actor_id":"1","source":"synthetic mapping fixture","method":"synthetic fixture"}]}
```

`events.jsonl` (one JSON object per line):

```json
{"schema_version":"perception-event/v1","run_id":"synthetic-run","sensor_id":"camera-1","event_type":"detection","capture_time_s":1.0,"detection_time_s":1.1,"clock":"simulation-clock","frame":"map","track_id":"track-1","actor_id":"1","association":"verified","association_source":"synthetic association fixture","producer":"synthetic test","source":"synthetic event fixture","source_kind":"perception_pipeline","status":"recorded"}
```

Pass the manifest with `--evidence-manifest` and `--run-id` to the existing `scripts/build_conditional_analysis.py` command. The new output path must not already exist. `external_evidence.first_detection` contains the event or an unavailable reason; the existing first-detection field and assumed calculations remain independent. The existing Dashboard and medoid readers do not expose the new field yet.

Not implemented: generic sensor profile/mount contract, source-bound association validation, event clock conversion, planner/control/actuator events, static and moving occlusion coverage, and status-aware measured-response calculations. Partial geometry remains unavailable. Future ADS data needs an adapter and validation against its actual producer and message format.
