# 2026-11-10 implementation handoff

## 2026-11-13 conditional analysis extension

Implementation resumed on the separately approved Phase A extension. The visibility reader previously accepted declared complete coverage without verifying dynamic occluders; it now conservatively keeps line-of-sight unavailable. Profile, counterfactual calculation, integration, and tests are in progress. Preserve existing mixed worktree changes.

Two illustrative profiles (0.5 s and 1.0 s delay), a sampled oriented-box counterfactual calculator, and a hash-pinned local builder were added; 30 Analyzer regression tests passed. The Trial 12152 FOV candidate occurs in its first recorded frame, so its true entry time is left-censored. The latest prototype artifacts include this flag, an algorithm hash, and the assumption that actor reference points are rectangle centers; older preliminary artifacts remain separate. A local sidecar index lists both artifact hashes. The optional evidence API verifies trial, matched medoid trajectory, action and artifact fingerprints; real HTTP returned both profiles and rejected a mismatched trial/cluster with 409. Replayer has a conditional panel, Q&A can summarize the profiles, and hash-checked medoid prompt input is optional when clip start is zero. TypeScript, eight focused Dashboard tests and one medoid loader test passed; a local keyless handler check returned the correct limitations. Actual browser presentation, real model output validation, further physical validation and full end-to-end tests remain open. See [Phase A](PhaseA.md) and [Phase B](PhaseB.md).

Chromium found the `6_cluster_s=0.5947` selector visible, enabled and stable, scrolled to it and began a click, but the click timed out after 30 s. An attempt to cache repeated cluster-count calculations passed TypeScript but a retry still timed out at 120 s; no speedup or browser acceptance is established. The browser did not verify the conditional panel or Q&A flow. The VSCC standards attachment has not yet been reviewed at clause level. The Dashboard dev server started for this check remains on lab loopback port 3000; inspect existing processes before starting another server.

Subsequently, a Web Worker prototype for clustering uniqueness passed one synthetic parity test, but a clean browser retry still timed out after 120 s. The prototype and associated unverified selection changes were removed; no speedup is claimed. Profile the remaining selection/render path before attempting another fix. A dev-server motion stream also logged `Controller is already closed` after cancellation and needs separate investigation.

**Phase A extension in progress following the user's new request.** This is a handoff, not a declaration that the project is complete. Preserve the mixed, uncommitted worktree changes.

### Next session: start here

1. Read the latest [Phase B](PhaseB.md) and [Phase F](PhaseF.md) checkpoints. Verify the Dashboard process and its port before starting another server; two Next.js dev servers in the same checkout can conflict through `.next`.
2. Investigate the `6_cluster_s=0.5947` selection: the accessible row appeared once, but a normal Chromium click timed out. A separate programmatic-click probe was still busy and was stopped on pause; it did not establish whether C1 is Trial 12152. Capture the full click log and inspect scrolling, overlays and render load before changing the UI. The new labels and keyboard behavior have passed TypeScript but have not passed this user-flow check.
3. Verify the single-case and guided-analysis demos in the browser. Keep the already verified cross-scenario demo separate from human acceptance. Review Heatmap crop appearance, slow 234 MB uncompressed motion loading and missing motion for 869 trials.
4. Continue Phase F's paired provider runner, evaluation and demo trace. Paid provider runs, study thresholds/budget and voice still have separate decisions in [Phase F](PhaseF.md); do not represent mock checks as model evaluation.
5. Review `git status --short` before staging. The latest phase commit is `89cfdf9`; the current UI, documentation and Phase F changes are uncommitted and mixed with pre-existing `.env`, dock-layout, document relocation/deletion and other user changes. Do not include those unrelated changes accidentally. No commit or push was made for this handoff.

## Phase and visualization review — 2026-11-10

Phase A–E describe completed **accepted or approved scopes**, not completion of every original research goal. Phase F remains in progress. Each [Phase A](PhaseA.md), [B](PhaseB.md), [C](PhaseC.md), [D](PhaseD.md), [E](PhaseE.md), and [F](PhaseF.md) now begins with delivered capability, remaining checks, and a design-basis or evaluation note. The latest Replayer playback regression remains open; this documentation review did not rerun browser or model tests.

Visual design draws on the [Shen et al. survey](https://arxiv.org/abs/2109.03506), [Eviza](https://www.tableau.com/research/publications/eviza-natural-language-interface-visual-analysis), [interactive data facts](https://www.tableau.com/research/publications/augmenting-visualizations-interactive-data-facts-facilitate-interpretation), and [Tableau Pulse](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) as documented in the individual phase notes. These provide design rationale and examples; the notes do not claim every feature was directly implemented from those sources or that usability has been established. The project-specific design still needs systematic task and user evaluation.

## Start here

- **Phase A–D are complete for their accepted scope.** Phase D was committed on local `main` as `9b89103`. The phase commits are tracked locally.
- **Phase E passed its gate for the approved Case Study 2/3 scope and was committed locally as `89cfdf9`.** The user approved the Case Study 2/3 archetype and canonical fields. The local comparison producer verifies every archive/export trial row and generates hash-indexed manifests, canonical features, and explicit pairwise decisions. A fixed-path, read-only Dashboard API and **Analysis → Cross-scenario** panel are implemented. Automated checks, HTTP and Chromium pass for Batch 8/9. Synthetic compatibility checks now pass.
- **Phase F preparation has started.** The fixed 40-case corpus and offline exporter are implemented. Two independent exports produced identical bytes and included the 32 model cases. The eight policy cases have a passing local inventory-driven suite. Provider comparison, independent demo reproduction and optional voice remain open. See [PhaseF.md](PhaseF.md).
- **Evaluation regression update** · Two repeatable tests cover adapter input identity, error redaction and review tampering. Partial reviews now retain an observed forbidden-claim count. The tests passed; provider evaluation remains open.
- **Policy evidence update** · The eight Phase F policy cases are mapped to existing Phase D tests in `docs/evaluation/policy-case-trace.md`. The three suites passed 13 tests. These earlier tests use synthetic fixtures. The inventory-driven suite is recorded below.
- **Inventory execution update** · `app/dashboard/src/app/api/_lib/phaseFPolicyCases.test.ts` reads and exercises the eight policy entries. All 8 cases and the inventory check passed. `results/evaluation/phase-f/policy-cases-v1.json` records the inventory hash and test output. The tests use isolated synthetic approval bindings and two existing indexed local marker checks; they are not a new browser or model evaluation.
- **Pause checkpoint** · See [the worktree and resume checklist](#pause-checkpoint). Phase B renderer verification and Phase F evaluation remain open. The [Phase E handoff](#phase-e-resume-order) records the verified comparison inputs and outputs.

The [implementation plan](1016-1020implement_plan.md) is the working specification. The [meeting record](1016-1020meeting.md) supplies the original requirements. Use the [phase template](PhaseTemplate.md) when recording verification and acceptance.

## Dashboard follow-up

- **Saves** defaults to the read-only archive and original Payload save rows. **Manage saves** reveals paired caches and deletion controls. Selecting an original can reuse its paired cache.
- **Cross-scenario** opens without selecting clustering at `/batch/8?section=cross-scenario` or `/batch/9?section=cross-scenario`. Browser checks passed for both. The panel shows the AVS limitation and separate coverage first. The six run-level checks are under **Run-pair details**.
- Both archived populations use ITRI. The lab and public Payload deployments each use a shared Ego record for Batch 8 and 9, with different ID namespaces and separate sessions. Neither Ego record carries a run-bound build or configuration digest. A combined AVS-specific ODD boundary remains unavailable. See [the Phase E follow-up](PhaseE.md#dashboard-follow-up-and-avs-provenance).

## Phase status and evidence

| Phase | Delivered and verified | Scope limit or remaining check |
| --- | --- | --- |
| [A · Single-case evidence](PhaseA.md) | Local archive accepted. Batch 8 Trial 12152 has a derived CuttingIn collision at 14.64 s and derived Ego speed of 2.419 m/s. Capability and visibility cards carry provenance. Three event tests and 25 Analyzer tests were recorded. Initial implementation is in `7909da0` and `29098fa`. | Primary verdict is `insufficient_data`. Historical detection, response latency, actual brake/steering limits, friction, grade, and verified line of sight are unavailable. The production canonical Payload round trip for this archived case and future perception/control capture are deferred. |
| [B · Evidence-first Replayer](PhaseB.md) | User accepted the original scope. Commit `5043b30` introduced vehicle-local cards; later work in `9b89103` addressed playback and save handling. A longer Chromium check confirmed Play/Pause after motion became ready. Unused failing Heatmap requests were removed. | Motion loading is slow and covers 3,000 of 3,869 trials. Legacy narratives remain readable pending verified migration. |
| [C · State-aware Q&A](PhaseC.md) | Commit `d676eec`. Floating Conversation and ODD Q&A share run-scoped history. The active batch, Ego, run, selected trials, playhead, and actor can ground evidence questions. Right-clicking a Replayer pane can attach its context. Luna returned an answer with a retrieved source in a live Batch 8 check. | Local evidence lookup requires an indexed artifact. Gemini provider-mismatch handling was verified. A live Gemini answer and a fair cross-provider evaluation remain Phase F work. Keys are held separately by provider in page memory. |
| [D · Constrained lab agent](PhaseD.md) | User approved all three actions and the overall lab policy. Commit `9b89103` delivers exact marker seek, Markdown evidence download, and a single-trial collision-window calculation. A clean candidate passed 31 Dashboard tests, 19 Python tests, and TypeScript. Browser and HTTP checks covered cancellation, successful actions, source hashes, and cross-session denial. | Lab opt-in only. The browser session is an execution boundary for the lab workflow. Shared deployment needs authenticated user identity. Simulation, arbitrary file/URL access, remote writes, and generic paid jobs are outside this scope. |
| [E · Scoped ODD comparison](PhaseE.md) | Generator and 13 Analyzer tests; three Dashboard reader tests; TypeScript; real HTTP GET. Four manifests and seven indexed artifacts were verified and reproduced byte-for-byte. The feature table has 6,849 distinct trials with per-field statuses. The three Batch 8 runs deduplicate to one cohort; Batch 8/9 speed support is disjoint. | Both Dashboard pages and native exports verified in Chromium. Laptop review is optional. Batch 7 stays separate while its archived delay unit is investigated. |
| [F · Evaluation, demos, voice](PhaseF.md) | Fixed inventory of 40 cases and five pinned sources. Offline export produces 32 byte-reproducible model inputs. A reviewed NHTSA background entry and pending VSCC entry are recorded. | The eight inventory-driven policy cases pass locally. The provider runner, human scoring of real answers, independent browser reproduction of three demos and R01–R27 closeout are open. Confirm study method, thresholds and budget before a paid run. Voice has a separate gate. |

## Pause checkpoint

**Resumed follow-up:** A fresh port-3000 Dashboard and Chromium probe returned HTTP 200 for local analysis, clustering and the 19 MiB motion archive. The motion-coverage indicator did not appear within a 90-second wait; no timeline markers appeared and the slider remained at zero. Two `/api/graphql` requests failed, and an evidence request was aborted. It is not yet known whether the archive transfer or decompression finished, or whether either request failure is causal. Next inspect response completion, browser memory/processing and the motion-loading lifecycle. Full observations are in [Phase B](PhaseB.md).

**Longer follow-up:** Waiting for the motion coverage succeeded: `3000/3869` trials and 13 markers appeared. Motion download completed about 48.6 s after navigation. Play advanced the slider, and Pause held it constant. Thus the prior zero-slider result was observed before the motion-ready condition and does not demonstrate a playback defect. The long loading delay, missing motion for 869 trials, two failed GraphQL requests, laptop behavior, and zoom alignment remain to investigate. See [Phase B](PhaseB.md).

**Loading feedback increment:** Replayer shows a loading status and disables Play during archive loading, while keeping Pause available. TypeScript and seven clock/archive tests passed. Chromium verified the loading message, disabled Play, its removal when motion became ready, then advancing and pausing playback. A separate browser check confirmed Space cannot start playback while the loading message is visible. This is feedback, not a loading-performance fix.

**GraphQL and demo follow-up:** The failed `/api/graphql` calls were Heatmap's `GetBatchImages`; the resulting state was never read. Removed that unused fetch from Heatmap. TypeScript passed, and a fresh Chromium check of both direct cross-scenario pages showed the expected populations, disjoint speeds and AVS warning with no GraphQL failures. The actual Payload-save Heatmap crops and the remainder of the independent demo walkthrough are still to be checked. [Phase B](PhaseB.md) · [Phase F](PhaseF.md)

**Cross-scenario demo:** Chromium independently expanded all six run-pair decisions on both Batch 8 and 9 pages. Both showed `duplicate_cohort` and `no_common_speed_support`; both linked native exports returned HTTP 200 with their correct `batch_id` (8 and 9). Human review and the other two demos remain open. [Phase F](PhaseF.md)

**Clustering discoverability:** The result list now displays the existing rounded run key and source-result index on each row and supports keyboard selection with an accessible name and selected state. The index only distinguishes rows within that loaded analysis; it does not replace manifest/hash identity. TypeScript passed. Chromium found the intended six-cluster row, but a normal click timed out. A separate programmatic selection probe was stopped at the user's pause request and did not verify Trial 12152. [Phase F](PhaseF.md)

**Payload Heatmap source check:** After removal of the unused GraphQL call, Chromium loaded the existing Payload save; eight Heatmap PNG requests returned HTTP 200 and canvases were present. This does not by itself verify the visual correctness of every crop. [Phase B](PhaseB.md)

The previous pause ended when the user requested resumption. The more recent checks above supersede the original zero-slider and GraphQL observations below; slow loading, incomplete motion coverage and laptop review remain open.

| Work item | Current evidence and remaining work |
| --- | --- |
| Saves and source ownership | The archive is a read-only reproducible entry. Payload document 208 is the original save and 210 is its derived uniqueness cache. Chromium verified the compact default, **Manage saves**, and **Done**. A prior switch reached 3,869 trials and the correct active row, but logged renderer disposal errors and exceeded the visibility timeout. See [Phase B](PhaseB.md). |
| Renderer lifecycle | Local plot changes guard by live instance, cancel pending debounced draws and handle asynchronous command rejections. TypeScript and seven clock/archive tests passed; the isolated save-switch check did not reproduce the destroyed-instance error. Later loaded-motion tests verified Play and Pause, and the unused Heatmap GraphQL call causing the two browser errors was removed. Slow load, missing trajectories and laptop verification remain open. |
| Cross-scenario follow-up | The direct Batch 8 and 9 entries work before selecting a clustering. Chromium verified the collapsed pair details, distinct populations and digest-checked native export for each batch. The current UI compares coverage. It flags AVS build/configuration as unverified and has no combined-boundary computation. See [Phase E](PhaseE.md#dashboard-follow-up-and-avs-provenance). |
| Research rationale | The Shen and Tableau note now connects presentation, dialogue management and interaction to Phases B–D, and shows the same disclosure pattern in Phase E. It records the difference between functional browser checks and measured usability. [Research note](documents/Towards%20Natural%20Language%20Interfaces.md) |
| Phase F local artifacts | `app/llm_pipeline/qa_checks/agent_model_eval.json` and `prepare_agent_model_eval.py` define and verify the fixed corpus. `invoke_agent_eval_case.py` supplies a mock-verified single-case provider adapter; the bounded paired runner remains open. `score_agent_model_eval.py` reports structural matches and separate citation denominators. It generates and ingests a manual-review worksheet containing the pinned input, evidence and response; modified content is rejected. Three draft demo walkthroughs and source manifests are in `docs/demos/`; their input hashes were verified locally. Browser reproduction remains open. Synthetic checks passed; no provider evaluation has run. `docs/references/safety_background_registry.yaml` contains external background entries. These changes and the latest Dashboard follow-ups are still in the local worktree. [Phase F](PhaseF.md) |

### Resume checklist

1. Run the Batch 8 browser regression using the archived save. Confirm the expected medoid and motion data are present before asserting the 9.70 s marker. Check that Play advances the clock, Pause holds it, and changing saves resets the clock. Capture page and server errors. Previous clock unit tests cover pause and repeated seek, while the newest full-browser playback regression is open.
2. Prepare the Phase F score and policy harness and pin each demo's artifact identities. Keep the two model runs on identical inputs and record runtime failures separately. The Phase F record gives the proposed quality thresholds and prerequisites for a paid pilot.
3. Verify each demo and complete the R01–R27 evidence trace. If a voice rollout is requested, use its separate approval and verify the existing text safeguards first.

**Worktree checkpoint.** The latest local phase commit is `89cfdf9`. The latest UI, renderer and Phase F preparation are uncommitted. Review the existing mixed changes before staging, especially the Dashboard settings, the user's dock layout edits and relocated reference files.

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
