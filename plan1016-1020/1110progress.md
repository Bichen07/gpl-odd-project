# 2026-11-10 implementation handoff

## Start here

- **Phase A–D are complete for their accepted scope.** Phase D was committed on local `main` as `9b89103`. The phase commits are tracked locally.
- **Phase E passed its gate for the approved Case Study 2/3 scope.** The user approved the Case Study 2/3 archetype and canonical fields. The local comparison producer verifies every archive/export trial row and generates hash-indexed manifests, canonical features, and explicit pairwise decisions. A fixed-path, read-only Dashboard API and **Analysis → Cross-scenario** panel are implemented. Automated checks, HTTP and Chromium pass for Batch 8/9. Synthetic compatibility checks now pass.
- **Phase F is planned.** It starts after Phase E verification and a separate commit. Model comparison, reproducible demonstrations, and voice are separate deliverables.
- **Next implementation task** · Prepare the fixed Phase F evaluation corpus and reproducible demos. The [Phase E handoff](#phase-e-resume-order) records the verified comparison inputs and outputs.

The [implementation plan](1016-1020implement_plan.md) is the working specification. The [meeting record](1016-1020meeting.md) supplies the original requirements. Use the [phase template](PhaseTemplate.md) when recording verification and acceptance.

## Phase status and evidence

| Phase | Delivered and verified | Scope limit or remaining check |
| --- | --- | --- |
| [A · Single-case evidence](PhaseA.md) | Local archive accepted. Batch 8 Trial 12152 has a derived CuttingIn collision at 14.64 s and derived Ego speed of 2.419 m/s. Capability and visibility cards carry provenance. Three event tests and 25 Analyzer tests were recorded. Initial implementation is in `7909da0` and `29098fa`. | Primary verdict is `insufficient_data`. Historical detection, response latency, actual brake/steering limits, friction, grade, and verified line of sight are unavailable. The production canonical Payload round trip for this archived case and future perception/control capture are deferred. |
| [B · Evidence-first Replayer](PhaseB.md) | User accepted. Commit `5043b30` introduced vehicle-local cards with derived actions, timestamps, numeric details, and citations. Later work incorporated in `9b89103` fixed play/pause, seek revisions, source resets, and archived-save handling. | Legacy cluster and medoid narratives remain readable. Retire them only after completing and verifying the documented replacement migration. |
| [C · State-aware Q&A](PhaseC.md) | Commit `d676eec`. Floating Conversation and ODD Q&A share run-scoped history. The active batch, Ego, run, selected trials, playhead, and actor can ground evidence questions. Right-clicking a Replayer pane can attach its context. Luna returned an answer with a retrieved source in a live Batch 8 check. | Local evidence lookup requires an indexed artifact. Gemini provider-mismatch handling was verified. A live Gemini answer and a fair cross-provider evaluation remain Phase F work. Keys are held separately by provider in page memory. |
| [D · Constrained lab agent](PhaseD.md) | User approved all three actions and the overall lab policy. Commit `9b89103` delivers exact marker seek, Markdown evidence download, and a single-trial collision-window calculation. A clean candidate passed 31 Dashboard tests, 19 Python tests, and TypeScript. Browser and HTTP checks covered cancellation, successful actions, source hashes, and cross-session denial. | Lab opt-in only. The browser session is an execution boundary for the lab workflow. Shared deployment needs authenticated user identity. Simulation, arbitrary file/URL access, remote writes, and generic paid jobs are outside this scope. |
| [E · Scoped ODD comparison](PhaseE.md) | Generator and 13 Analyzer tests; three Dashboard reader tests; TypeScript; real HTTP GET. Four manifests and seven indexed artifacts were verified and reproduced byte-for-byte. The feature table has 6,849 distinct trials with per-field statuses. The three Batch 8 runs deduplicate to one cohort; Batch 8/9 speed support is disjoint. | Both Dashboard pages and native exports verified in Chromium. Laptop review is optional. Batch 7 stays separate while its archived delay unit is investigated. |
| [F · Evaluation, demos, voice](PhaseF.md) | Evaluation and demo requirements are recorded. | Fixed model corpus, thresholds, study and budget decisions, model comparison, three reproducible demos, and optional push-to-talk are pending. Voice follows successful text safeguards and separate approval. |

## Lab workflow to verify

1. In the SSH terminal on the lab server, start Dashboard with the [lab-only approval command](../README.md#option-a--development-mode-default-laptop-workflow). Normal development uses the same SSH flow. The approval workflow binds the server to loopback.
2. In a separate laptop terminal, keep the SSH tunnel open. Open [Batch 8 on the laptop](http://127.0.0.1:13000/batch/8). The default tunnel maps laptop port `13000` to lab port `3000`. If Next.js reports another lab port, change the tunnel's destination to that port.
3. Under **Saves**, choose **Case Study 3 · Archived demo**, then select **Clustering → Medoid → C0: Pass First Safe** (Trial 8026). In **Time** mode, check that the clock advances during playback and freezes after **Pause**. At 9.70 s, look for CuttingIn's conflict or near-miss card and open its evidence.
4. In the floating Conversation, use **Auto** and try one or more keyless operations below. The approval buttons require the lab startup command.

| Try | Expected result |
| --- | --- |
| Right-click the Replayer and choose **Ask about this moment** | Playback pauses. Conversation identifies the active Ego and captures the playhead. |
| `Jump to 9.70 s` | **Review jump → Confirm jump** moves the paused Trial 8026 replay to 9.700 s. Cancel leaves it in place. |
| `Export evidence report` | **Review evidence report → Confirm download** downloads Markdown to the laptop. It includes selected trials, evidence gaps, and source SHA-256 values. One to eight trials are allowed and at least one needs indexed evidence. |
| `Analyze collision window at 9.70 s` | **Review collision-window analysis → Confirm analysis** returns actor motion intervals and unknown portions of the window. |
| Trial 12152 in `6_cluster_s=0.5947`, `Analyze collision window at 14.64 s` | Window 12.64–16.64 s. Ego has 1.46 s covered by derived motion annotations and 2.54 s unknown. The 14.64 s marker preserves both actor labels for the same time. |
| Trial 12152, `Compare trial assumptions` | Four separately labelled illustrative stopping distances, spanning 0.4778–1.7947 m. The capability card remains `insufficient_data`. |
| `What does cluster 0 show?` with Luna | Select `gpt-6-luna · OpenAI` and enter the OpenAI key via the key icon or **Analysis → Model setup**. This model-backed question is separate from the keyless operations. |

Phase D approvals are action-specific, same-browser, single-use, and expire after 60 seconds. Local execution and job records are retained for seven days, with cleanup on later confirmations. Each action has zero model calls. Approval POST bodies are capped at 16 KiB. Each Dashboard process allows 24 requests per minute per browser and action. Each confirmation has five seconds to reach the publication check. See the [Phase D exit decision](PhaseD.md#exit-decision).

## Storage and compatibility

| Data | Location and identity |
| --- | --- |
| Repository demo | **Case Study 3 · Archived demo** uses the repository Case Study 3 analysis and trajectory ZIPs and pins `3_cluster_s=0.8032`. The old fixture button is represented by this single visible archive entry. |
| Payload save | `lab_casestudy3-3.zip` is the separately managed Payload document 208. Document 210 is its uniqueness-cache derivative. The picker uses the derivative when valid and falls back to the original on failure. Audited inputs share the same ITRI trials and full clustering entries with the demo. The demo explicitly selects one clustering and the uploaded ZIPs lack a stored selection. See [the hash inventory](PhaseB.md#save-identity-audit). |
| Analyzer evidence | `results/batch<id>/<run>` for ITRI and `results/batch<id>_<ego>/<run>` for other Ego configurations. Each run's manifest identifies the evidence. Cluster `raw/`, `processed/`, and `output/` hold source data, deterministic evidence, and generated explanations respectively. |
| Native ODD export | Each Ego's run has `odd/input/odd_all_trials.json`, `odd/output/odd_boundary_export.json`, and `odd/snapshots/odd_boundary_export.kNN<k>.json`. Legacy locations remain readable. Dashboard and CLI write the same scoped layout. A set of three files is not a single filesystem transaction. |
| Rebuild variants | `results/variants/<batch>/<name>/<run>/` for a distinct result that would collide with a rounded silhouette folder. Variants are addressed explicitly from the CLI and use local capability cards. |
| Interaction and audit | Conversation uses the run's `conversation_log/`. Approved actions write separately to `results/.agent-audit/{replayer,evidence-report,collision-window}/`. The Markdown download lives on the laptop. |
| Model credentials | Model setup and the floating key panel share the selected model and separate provider keys in page memory. The tracked Dashboard `.env` must stay out of phase commits. |

For migration rules and fallback behavior, see [the shared artifact contract](1016-1020implement_plan.md#30-save-identity-and-artifact-ownership).

## Phase E resume order

1. **Delivered:** The local producer in `scripts/build_phase_e_comparison.py` uses the pinned Case Study 2/3 archetype and existing Batch 8/9 archives. It validates each trial ID, parameter name/unit/value, and boolean collision outcome against the native all-trials export. It records hashes for archive, template, archived map, Analyzer manifest, native export, boundary export, and clustering snapshot where available. Source inventory and exact fingerprints are in [Phase E](PhaseE.md).
2. **Delivered:** Run `python3 scripts/build_phase_e_comparison.py --output results/scenario_comparisons/case2-case3-v2` to reproduce the current output. It refuses an existing destination and publishes a staged directory. `v1` is retained as the prior snapshot; the Dashboard serves `v2`. See [comparison index](../results/scenario_comparisons/case2-case3-v2/comparison_index.json), [feature CSV](../results/scenario_comparisons/case2-case3-v2/cross_scenario_features.csv), and [summary](../results/scenario_comparisons/case2-case3-v2/cross_scenario_summary.json). The new CSV and manifests explicitly label values `recorded`, `configured`, or `derived` and store source paths/hashes. `v2` summary SHA-256: `8ccc2b1dcd7a5a5df701d6a78ee235de7f3e3c548f251fa6c4a6397674a626a2`; index SHA-256: `36ee55b81401c6b83d0470b7341c40a1636e8373945c04eefbd82614933f5762`.
3. **Verified result:** The four registered runs yield 6,849 distinct trial IDs. The three Batch 8 runs are the same 3,869-trial cohort (1,771 collisions), not independent samples; Batch 9 contributes 2,980 trials (1,234 collisions). Batch 8 speed coverage is 2.0000–3.9997 m/s and Batch 9 is 7.0013–13.9999 m/s. Their observed speed ranges do not overlap, so all cross-batch pairs return `no_common_speed_support`; the same-batch alternative clusterings return `duplicate_cohort`. Native kNN boundaries remain separate and exploratory.
4. **Delivered:** The read-only `GET /api/scenario-comparison` validates the fixed allow-listed artifact paths, every indexed SHA-256, symlink safety, and output schemas before returning the comparison. No caller-supplied file path is accepted.
5. **Delivered and verified in Chromium:** **Analysis → Cross-scenario** displays separate cohorts, population/ranges, pair decisions, limitations, and a link to each native ODD export. It does not combine native spaces or claim causality. Existing archives have no common speed support, so a synthetic positive-comparability fixture has not been added to the real view.
6. **Verified:** Chromium opened both batch pages and their native exports. Each displayed six pair decisions. Each export matched the indexed SHA-256, and each rejected a mismatched digest with HTTP 409. **Gate:** The compatibility checks passed for nine synthetic mismatch cases. The laptop review is optional under §16.

**Still unavailable:** Case Study 1 / Batch 7 remains excluded because its archive labels `OncomingStartDelay` in metres while the XOSC uses a condition delay. Actual per-trial runtime map, simulator/vehicle configuration, and road topology are not verified by matching packaged archive files.

## Reproducing the Phase D regression suite

Run Dashboard checks in `app/dashboard`.

```bash
bun x tsc --noEmit
bun test src/app/_shared/utils/{analysisState,guidedQa,replayerClock,savedAnalysisArchive}.test.ts \
  src/app/api/odd-chat/{agentPreview,collisionWindow}.test.ts \
  src/app/api/_lib/{clusteringSnapshot,replayerApproval,phaseDApproval.integration}.test.ts
```

Run Python checks from the repository root.

```bash
PYTHONPATH=app/llm_pipeline/python:app/analyzer/src conda run -n analyzer python -m pytest -q \
  app/llm_pipeline/qa_checks/{test_guided_odd_chat,test_clustering_snapshot}.py \
  app/analyzer/src/tests/{test_run_identity,test_action_annotations,test_capability_persistence}.py
```

The clean candidate passed 31 Dashboard and 19 Python tests. Browser and live HTTP evidence is recorded in the phase files. The actual browser check of the non-ITRI boundary export selector and an indexed non-ITRI Replayer remain optional reviews. Named-Ego CLI and API exports were verified separately, including a CLI rebuild from 3,033 Batch 7 ITRILatest archived trials.

## Git and workspace handoff

- The standalone Phase D commit is `9b89103`. Phase B and C are `5043b30` and `d676eec`.
- The Phase D commit excluded the existing Dashboard `.env` edit, `ScrollWorkspace.tsx` edit, prior root-document deletions, and unrelated workspace files. Some phase notes and relocated reference documents remain local changes. Review `git status --short` before staging anything.
- The Phase E closeout and reproducible artifact details are in [PhaseE.md](PhaseE.md).
