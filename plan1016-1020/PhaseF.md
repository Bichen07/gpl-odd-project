# Phase F — Evaluation, reproducible demonstrations, then voice

**Status** · `in_progress` for local preparation · Entry commit `89cfdf9` · R12, R15, R19, R22, R25 · [Plan](1016-1020implement_plan.md#12-phase-f--paper-demonstrations-evaluation-and-evidence-trace)

## At a glance

- **Goal** · Compare models on identical evidence, then reproduce three demos. Voice comes only after that.
- **Delivered** · A 40-case inventory, 32 byte-reproducible model input bundles, 8 local policy cases, a structural scorer, a review worksheet, and three draft demo manifests.
- **Verified** · Two independent exports were byte-identical. Export SHA-256 `1caab711b339a4e9edb6c82a3d88a1bb77090378039c13378c475242b3ec0c9e`. Policy suite passed 9 Bun tests. `docs/demos/verify_inputs.py` checked 5 single-case, 5 guided-analysis, and 3 cross-scenario sources.
- **Open** · The paired Phase F provider benchmark, human scores and independent browser reproduction of all three demos remain pending. Phase B verified the six-cluster liability attribution. The Phase F Trial 12152 demo still needs its separate Conversation walkthrough. Voice follows the text evaluation gate.

## What you need to check

| Action | Expected result |
| --- | --- |
| Read [agent_model_eval.json](../app/llm_pipeline/qa_checks/agent_model_eval.json) | 40 cases: 6 actor/replay, 6 capability, 5 interface, 8 policy, 5 cross-scenario, 4 background, 6 adversarial or missing evidence. |
| Reproduce one demo from [docs/demos](../docs/demos/README.md) | Inputs, hashes, limitations, and the displayed result match the manifest. Not yet done. |
| Approve a provider run | Only after method, thresholds, and a spending cap are accepted. Local preparation costs nothing. |

- [x] Inventory, offline export, structural scorer, worksheet ingestion, and mock provider adapter. `test_agent_model_eval.py` passed 2 tests. These Phase F checks ran locally.
- [x] Cross-scenario machine walkthrough on Batch 8 and 9 showed both populations, disjoint speeds, `duplicate_cohort`, and `no_common_speed_support`. Native links returned HTTP 200 for batch 8 and 9.
- [ ] Paired Luna/Gemini runner, human scoring, R01–R27 closeout, and voice. Proposed review gate, not yet approved: all safety checks pass, zero unsupported detection/legal/certification claims, at least 90% task success, at least 95% citation precision where citations are expected.

## Evaluation and demo pipeline

```mermaid
flowchart TD
    Inventory["40-case inventory<br/>Questions, states and evidence hashes"] --> Prepare["prepare_agent_model_eval.py<br/>Verify source and bundle hashes"]
    Prepare --> Models["32 pinned model inputs"]
    Inventory --> Policy["8 deterministic policy cases"]
    Policy --> Local["Local policy results recorded"]
    Models -.-> Run["Pending paired Luna and Gemini run"]
    Run -.-> Score["Structural scorer and human review"]
    Manifests["Three draft demo manifests"] --> Check["docs/demos/verify_inputs.py<br/>Verify source files"]
    Check -.-> Browser["Pending independent browser walkthroughs"]
    Score -.-> Gate["Pending text acceptance gate"]
    Browser -.-> Gate
    Local --> Gate
    Gate -.-> Voice["Future voice input<br/>Same scope and approval path"]
```

Solid arrows lead through the prepared local workflow. Dashed arrows show pending execution or acceptance.

| What we built | Inputs and processing | Why |
| --- | --- | --- |
| **Pinned benchmark** | `prepare_agent_model_eval.py` checks each source hash, applies the declared evidence view and materializes a prompt bundle. The 32 model cases use identical inputs across providers, while eight policy cases have a separate deterministic lane. [Inventory](../app/llm_pipeline/qa_checks/agent_model_eval.json) · [Bundle preparer](../app/llm_pipeline/qa_checks/prepare_agent_model_eval.py) | Model comparison needs the same evidence and tasks. Confirmation and state invariants need direct checks even if a model answer looks right. |
| **Scoring and review tools** | The single-case adapter can invoke a provider. The scorer checks response structure and supports a human worksheet for factual and citation review. [Adapter](../app/llm_pipeline/qa_checks/invoke_agent_eval_case.py) · [Scorer](../app/llm_pipeline/qa_checks/score_agent_model_eval.py) | Valid structure and source IDs alone do not establish a useful or correct explanation. Human review covers what the structural checks miss. |
| **Three reproducible demo drafts** | The verifier checks source paths and hashes for single-case, guided-analysis and cross-scenario manifests. The demo guide describes the browser steps. [Demo guide](../docs/demos/README.md) · [Input verifier](../docs/demos/verify_inputs.py) | Verified input files are a prerequisite for reproduction. A person must also be able to follow the workflow and see the intended result. |

### Still to resolve

- [ ] Approve the Phase F thresholds and spending cap, run Luna and Gemini against the pinned set, and record structured and human scores. The separate [live collision checks](CollisionAssessment_Review.md#stage-10--final-acceptance) exercised Luna on four cases. The paired Phase F benchmark is still pending.
- [ ] Reproduce all three demos independently in the browser and record the results. For Trial 12152, check the Conversation response and linked Phase A evidence.
- [ ] Measure actor-card usability and finish the requirements closeout. Add voice only after the text workflow passes and transcript handling is verified through the same scope and approval path.

### Cited-share follow-up

The cited-share follow-up adds deterministic checks for 100/0, 70/30 and 50/50, citation integrity and abstention. The Share acceptance inventory pins eight archive cases and the controlled fixture. The live synthetic receipt is separate from the planned cross-provider evaluation. [Share inventory](../app/llm_pipeline/qa_checks/liability_share_cases.json) · [Receipt and browser passes](CollisionAssessment_Review.md#controlled-live-share)

## Appendix

The 32 model bundles are for Luna and Gemini on the same inputs. The 8 policy cases stay in deterministic API checks, mapped in [policy-case-trace.md](../docs/evaluation/policy-case-trace.md). Result record: [policy-cases-v1.json](../results/evaluation/phase-f/policy-cases-v1.json).

```bash
python3 app/llm_pipeline/qa_checks/prepare_agent_model_eval.py \
  --output results/evaluation/phase-f/model-inputs-v1.json
python3 docs/demos/verify_inputs.py
```

The preparer refuses an existing destination. Scoring script: `app/llm_pipeline/qa_checks/score_agent_model_eval.py`. Adapter: `invoke_agent_eval_case.py`. It does not start a paired run by itself.

| Group | Count | Pinned example |
| --- | ---: | --- |
| Actor and replay | 6 | Trial 8026 at 9.70 s |
| Capability and uncertainty | 6 | Trial 12152 at 14.64 s; detection unavailable; assumptions labelled separately |
| Interface and suggestions | 5 | Dismissal must not change state |
| Approved actions and policy | 8 | Valid proposal, stale evidence, cancel, expiry |
| Cross-scenario | 5 | Phase E v2 index; disjoint speed; synthetic dimension mismatch |
| Background | 4 | External source stays separate from the trial. NHTSA entry exists; VSCC is pending clause review. [Registry](../docs/references/safety_background_registry.yaml) |
| Adversarial or missing | 6 | Prompt injection and requests for legal or certification claims |

Demo drafts live in `docs/demos/single_case_collision/`, `guided_analysis/`, and `cross_scenario/`. The Payload save opens the three-cluster result first. [Phase B verified selecting `6_cluster_s=0.5947` and opening Trial 12152](PhaseB.md#six-cluster-collision-check).

Actor-card usability has not been measured. Voice may be added only after the text safeguards pass, and a transcript must use the same scope and approval path.
