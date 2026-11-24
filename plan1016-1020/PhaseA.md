# Phase A — trustworthy single-case evidence

## Conditional analysis extension — in progress

The approved extension adds replaceable illustrative perception and vehicle profiles, conditional motion calculations, and separately labelled downstream presentation. The existing primary verdict remains independent. A review found that the existing visibility reader accepted a bare `coverage: complete` declaration while checking only static polygons; it now conservatively returns line-of-sight `unavailable` until actual static and time-varying occlusion evidence is implemented and verified. Implementation and regression checks are in progress.

- Added `app/analyzer/config/conditional_profiles/demonstration.yaml`, `app/analyzer/src/conditional_analysis.py`, and `scripts/build_conditional_analysis.py`. The profile uses 120°, 40 m, 0.5 s and 4.5 × 1.8 m as reorganizeillustrative assumptions, plus 0, 5.0 and 8.2 m/s² sensitivity scenarios. No profile value is an actual vehicle measurement.
- The first local Trial 12152 candidate found the target inside the assumed FOV/range at the first trajectory frame, 0 s. This is **left-censored**: entry could have occurred before the recording. An initial preliminary artifact was generated under that trial's `processed/` directory; it predates the left-censor flag and must not be presented as a final result. It has not been indexed or connected to Dashboard, agent, or medoid.
- A second illustrative profile with 1.0 s total delay was added, yielding a distinct profile hash. The latest outputs are [0.5 s](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/conditional_analysis.demonstration-v1.r5.yaml) (SHA-256 `a5a82c72d87b1341d968d7191bf263ef925cf5a3ebdd95c736aeb94cf6726a77`) and [1.0 s](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/conditional_analysis.demonstration-delay-1s-v1.r4.yaml) (SHA-256 `d81a78460d235255f26fa483693de3f07cb2c7024a75d7d0d9040e29f44f552f`). A local `conditional_analysis.index.json` records identities and hashes. A new optional evidence reader verifies the index, trial, medoid trajectory, action and artifact hashes, and the Replayer evidence endpoint supports `kind=conditional`; a synthetic tamper/mismatch test and TypeScript passed. It has not yet been validated end-to-end or integrated with the UI, chat or medoid. Older files are preliminary. Both profiles are assumptions, not run-bound sensor facts.
- `PYTHONPATH=app/analyzer/src conda run -n analyzer python -m pytest -q app/analyzer/src/tests/test_conditional_analysis.py app/analyzer/src/tests/test_visibility_analysis.py app/analyzer/src/tests/test_capability_analysis.py app/analyzer/src/tests/test_capability_schema.py app/analyzer/src/tests/test_capability_sources.py app/analyzer/src/tests/test_capability_persistence.py`: 30 passed. Additional coverage, artifact indexing, medoid/Q&A/UI integration and browser verification remain required.
- Local HTTP `GET /api/replayer-evidence?...&kind=conditional` returned both profiles for Batch 8 / cluster 1 / trial 12152; a different trial or cluster returned HTTP 409. The keyless `Compare trial assumptions` handler returned both profiles and stated left-censoring, missing detection/occlusion, assumed dimensions and fixed other-actor trajectory. TypeScript and eight targeted Dashboard tests passed. The Replayer panel and this Q&A path still require browser checks. The sidecar index is separate from the original run manifest; the reader requires the original indexed medoid annotation and verifies the sidecar entries and the active medoid trajectory hashes.
- `split_analysis.py` now optionally appends source-bound conditional inputs to the medoid prompt only when the clip start is exactly zero and the conditional reader verifies trial and file hashes. Legacy packs and the existing `medoid_trial.yaml` writer remain supported. One synthetic Python test passed for correct and tampered inputs; a real provider response, its handling of assumption language, and the end-to-end medoid workflow have not yet been evaluated. Prompt instructions alone do not guarantee a model's response will preserve these distinctions.

### Extension checklist

- [x] Build separate 0.5 s and 1.0 s assumed profiles and collision-analysis artifacts; preserve the existing capability verdict.
- [x] Reject mismatched trial/cluster evidence and tampered trajectory/artifact bytes; the local API returned 200 for Trial 12152 and 409 for mismatches.
- [x] Add optional Replayer profile panel, keyless Q&A comparison and hash-checked medoid prompt context; TypeScript and focused tests pass.
- [ ] Verify Replayer and Q&A in a real browser. Selecting `6_cluster_s=0.5947` timed out after the browser began the click; it has not been shown that the panel works in the user's workflow.
- [ ] Evaluate a real medoid LLM response and add a reliable output-level safeguard against unsupported claims. The present prompt is not proof that generated text respects the evidence.
- [ ] Review the current VSCC standards attachment and applicability; the [VSCC standards page](https://www.vscc.org.tw/Home/Content/3505) is identified but its relevant clauses have not been verified. [NHTSA SGO](https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting) and [SCI](https://www.nhtsa.gov/research-data/special-crash-investigations-sci) supply background, not measurements for this trial.
- [ ] Add stronger coverage for differing sampling, occlusion, time alignment and independent numerical/physics review before using these exploratory results as research evidence.

**Files changed by this extension:** New profile YAMLs under `app/analyzer/config/conditional_profiles/`; new Analyzer calculator and tests (`conditional_analysis.py`, `test_conditional_analysis.py`); new local build/index scripts under `scripts/`; visibility reader and its tests; Dashboard evidence reader, endpoint, conditional-evidence test, Replayer panel and Q&A handler; `llm_pipeline/conditional_medoid.py`, its test, and `split_analysis.py`. The two new trial artifacts and index are generated under ignored `results/`. No existing medoid YAML or Payload record was deleted or replaced. `1016-1020implement_plan.md`, `PhaseA.md`, `PhaseB.md`, and `1110progress.md` record the extension and open checks. The worktree also contains changes that predate this extension; they have not been staged or committed here.

To reproduce a separate 0.5 s artifact without overwriting the indexed profiles, run from the repository root (choose a new output name if it exists):

```bash
python3 scripts/build_conditional_analysis.py --trial-id 12152 \
  --trajectory 'results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/raw/trajectory.csv' \
  --trajectory-sha256 9f1de6cee9de52fb1544fdd58b0cba84dbdfddcb27648c0eeee48ca4c6716371 \
  --action 'results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/action.yaml' \
  --action-sha256 2e1e4c2198302a05c68d580e2a1d0ad949a25e0abcc0312764d03f2cb8a84dec \
  --profile app/analyzer/config/conditional_profiles/demonstration.yaml \
  --output 'results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/conditional_analysis.manual-check.yaml'
```

The new file is deliberately **not automatically added to the existing index**; do not change that index while another consumer is using it. The current index already lists the two profiles above. This local builder does not contact Payload.

For the current sample, the other actor is already within the assumed FOV/range in the first recorded frame; no earlier entry time can be determined. Both profiles currently report no overlap at the evaluated sample frames under the fixed-heading, fixed-other-trajectory assumptions. This result is **not** evidence that the real collision was avoidable: sample intervals, assumed box sizes/centers, unknown occlusion, reaction and vehicle capabilities all limit it.

### Reference-source review

- [VSCC vehicle safety standards listing](https://www.vscc.org.tw/Home/Content/3505) identifies a downloadable Taiwan vehicle safety testing standards package. Use it to find applicable vehicle categories, conditions and test procedures after reviewing the actual attachment and its effective version. The listing alone does not establish a detection latency, braking capability, or applicability to this simulated vehicle; the relevant attachment/clauses remain unverified.
- [NHTSA ADS/ADAS crash reporting](https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting) supplies external incident descriptions and data-field definitions that can motivate review cases and missing-data fields. NHTSA warns reports may be incomplete, unverified or duplicated and counts lack exposure normalization. They are not the simulated trial's measurements or legal-fault labels.
- [NHTSA Special Crash Investigations](https://www.nhtsa.gov/research-data/special-crash-investigations-sci) describes in-depth crash dynamics and safety-system investigations. Use published cases to design future qualitative review exercises, subject to each case's available evidence and jurisdiction; no external crash has yet been used as ground truth for Trial 12152.
- [esmini ideal sensor](https://esmini.github.io/monolith.html) motivates FOV/range filtering of object reference points; its limitations include stationary objects and reference-point visibility. [PEM research](https://arxiv.org/abs/2302.11919) motivates a future calibrated error model, which has not been implemented here.

**Status:** `complete — local scope accepted` (2026-11-07)
**Requirements:** R05–R10, R24
**Commit:** `29098fa`
**Deferred:** Phase-A A3 perception/control capture; the unrelated remote Payload run.


## Current checkpoint — 2026-11-10

- **Usable:** Local single-trial collision, motion, capability and visibility evidence with provenance; Trial 12152 is an archived example. Synthetic sensitivity results are labelled assumptions, not measurements.
- **Not established:** Historical first detection, actual response delay and braking/steering limits, verified line of sight, and legal responsibility. The remote canonical Payload write-back remains deferred; it is not a prerequisite for the accepted local scope.
- **Review:** Inspect the source/status and `insufficient_data` verdict in the capability card; verify run/trial identity before joining a Dashboard save to an artifact.
- **Design basis:** This phase supplies data and provenance, not a validated visualization design. See [Shen et al.](https://arxiv.org/abs/2109.03506) for separating data transformation from presentation; the collision and physical methods come from the sources and caveats below, not from that survey.

## Goal

Turn one archived collision case into a traceable engineering-evidence package. The
system may describe observed motion and derived collision facts, but must not claim
that the ADS detected an actor, made a particular decision, is legally responsible,
or is certified safe.

## Delivered

| Output | What it establishes | Current local case |
| --- | --- | --- |
| `action.yaml` | Rule-based actor actions and interaction/collision context. | `CuttingIn` collision is **derived** at 14.64 s. |
| `capability.yaml` | Collision source, kinematics, input status/provenance, capability verdict. | `insufficient_data`; Ego collision speed is **derived** as 2.419 m/s. |
| `visibility.yaml` | Separates detection, FOV/range opportunity, and line-of-sight opportunity. | All are **unavailable**. |
| Capability/visibility endpoints | Read-only retrieval of the Analyzer artifacts. | No analysis or state change occurs. |

### Why visibility is unavailable

- No timestamped sensor or tracker event exists, so `first_detected` cannot be inferred.
- No versioned FOV/range profile is attached, so FOV/range opportunity is unavailable.
- No complete map/occluder geometry is attached, so clear line of sight is unavailable.

This is the intended safe result. A trajectory can show what happened externally; it
cannot prove what the ADS perceived internally.

## Data-status rules

| Status | Meaning | Example in this case |
| --- | --- | --- |
| `recorded` | Directly stored by the producing system. | None for historical perception. |
| `derived` | Recomputed deterministically from identified inputs. | Polygon collision time; collision-speed sample. |
| `configured` | Bound to a run with a captured configuration/hash. | None for this archive. |
| `assumed` | Sourced, versioned sensitivity input; cannot change the main verdict. | RSS/UN-R152 braking sensitivity values. |
| `unavailable` | Not present in inspected evidence. | Detection, response delay, friction, grade, lane feasibility. |

Every later UI, LLM, agent, or paper export must retain these labels, sources,
units, rationales, and hashes.

## What was checked

| Check | Result |
| --- | --- |
| Scenario event recording | `3 passed` — positive timestamps, deduplication, observation mapping. |
| Analyzer capability/visibility/profile tests | `25 passed` — schema, provenance, unavailable handling, profile/geometry boundary, no verdict override. |
| Python compilation | Passed for modified Analyzer modules and archived-card builder. |
| Payload/PostgreSQL integration | Previously passed: Trial → observation-linked event → artifact path/hash round trip. |

Useful artifacts:

- [Capability card](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/capability.yaml) — SHA-256 `4c3ea2c4fe4b6c2acf035630a1547a28ad093264d9162d979dc4781a6898e0b5`
- [Visibility evidence](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/visibility.yaml) — SHA-256 `6e329a68132f0819ea9ab8189d9a5bc785123dd00170f48d7c764e6f56deda7f`
- [Action evidence](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/action.yaml)
- [Rebuild script](../scripts/build_phase_a_archived_card.py)

## User checks

- [x] Local Phase A scope accepted on 2026-11-07. Future perception capture and production canonical persistence remain deferred.
- [x] Analyzer output variants are local-only for capability cards. The builder skips canonical persistence for variants, and the persistence helper rejects a variant path before any Payload request.
- [x] Phase D's keyless trial overview reproduces the archived `14.64 s` derived collision time and `insufficient_data` verdict with source hashes. An isolated mismatch test confirmed that Q&A and Replayer withhold the supporting cards when the trajectory differs.
- [ ] When reviewing a case opened from **Payload saves**, verify its run and trial identity independently before using the archived capability card. The Dashboard save name describes the visualization source. The Analyzer manifest identifies the evidence source. See [the storage contract](1016-1020implement_plan.md#30-save-identity-and-artifact-ownership).

1. Open the capability card: collision must show `derived`; primary verdict must be
   `insufficient_data`; assumptions must remain separate from primary inputs.
2. Open the visibility evidence: all three fields must show `unavailable` with a
   reason; none may say the vehicle detected `CuttingIn`.
3. Run the documented test suite in the implementation plan; expect 3 scenario tests
   and 25 Analyzer tests to pass.

## Explicit exclusions

- The remote Payload `Trial 12152` is a different simulator run. It is excluded,
  not missing evidence. Local artifacts must never be merged into or written to it.
- The failed remote DAT download is only relevant if the team later studies that
  independent remote run.
- Sensor/tracker, planner, control, actuator, road-friction, grade, and legal
  responsibility analysis require future recorded evidence and remain unavailable.

## Handoff to Phase B

Phase B may use `action.yaml`, `capability.yaml`, and `visibility.yaml` to create
actor-local Replayer labels and an Evidence Drawer. It must:

- show action/collision labels only when a structured interval supports them;
- show `derived`, `assumed`, or `unavailable` beside relevant evidence;
- never render “detected,” causal blame, legal responsibility, certification, or an
  avoidability conclusion from these archived artifacts.

Phase B is now permitted. Its detailed work/checklist is in
[PhaseB.md](PhaseB.md); Phase C remains blocked until Phase B is implemented,
verified, committed, and accepted.
