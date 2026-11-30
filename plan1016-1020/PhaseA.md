# Phase A — trustworthy single-case evidence

**Status** · Local scope `complete`, accepted 2026-11-07 · Commit `29098fa` · R05–R10, R24 · [Plan](1016-1020implement_plan.md#5-phase-a--single-case-collision-physical-capability-and-candidate-responsibility-analysis)

**Still in progress** · Conditional profiles and the perception-event input prototype. They do not change the accepted verdict. A3 perception/control capture and the remote Payload round trip stay deferred.

## At a glance

- **Goal** · One archived collision can be described with source, unit, and status. The package must not say the vehicle detected an actor, is legally responsible, or is certified safe.
- **Delivered** · Trial 12152, run `6_cluster_s=0.5947`, cluster 1. CuttingIn contact is **derived** at 14.64 s. Ego speed is **derived** as 2.419 m/s. Primary verdict is `insufficient_data`. Visibility is **unavailable**.
- **Verified** · 3 scenario-event tests and 25 Analyzer capability/visibility tests passed for the accepted scope. A later conditional suite recorded 30 passes; the input-contract suite recorded 12 passes.
- **Open** · The six-cluster liability attribution passed Chromium for Trial 12152. Full-motion playback in that Payload save remains a separate check. A Trial 12152 model answer has not been scored. Remote Trial 12152 is a different run and must not be merged.

## What you need to check

| Action | Expected result |
| --- | --- |
| Open [capability.yaml](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/capability.yaml) | Collision is `derived`; verdict is `insufficient_data`; assumptions stay separate from primary inputs. SHA-256 `4c3ea2c4fe4b6c2acf035630a1547a28ad093264d9162d979dc4781a6898e0b5`. |
| Open [visibility.yaml](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/visibility.yaml) | Detection, FOV/range, and line of sight are `unavailable`. SHA-256 `6e329a68132f0819ea9ab8189d9a5bc785123dd00170f48d7c764e6f56deda7f`. |
| A Payload save | Confirm run and trial identity before using this card. The save name is not the Analyzer manifest. |

- [x] Local scope accepted 2026-11-07. Variants stay local; the persistence helper rejects a variant path before any Payload request.
- [x] Batch 8 Replayer comparison. Verified defaults, edit, timeline jump, VSCC source and JSON download. See [Phase B](PhaseB.md#editable-liability-attribution).
- [ ] Real medoid LLM output still needs a check that it does not promote assumptions. The applicable reference clause for the demonstrator is documented below.

## Evidence pipeline

```mermaid
flowchart TD
    Archive["Local archive<br/>trajectory.csv and action.yaml"] --> Builder["build_phase_a_archived_card.py"]
    Builder --> Capability["capability_analysis.py<br/>Contact, kinematics and primary verdict"]
    Builder --> Visibility["visibility_analysis.py<br/>Detection and geometry coverage"]
    Visibility --> Capability
    Capability --> Card["capability.yaml<br/>Derived contact and insufficient_data"]
    Visibility --> Record["visibility.yaml<br/>Perception fields unavailable"]
    Archive --> WhatIf["conditional_analysis.py<br/>Versioned, replaceable assumptions"]
    Profile["FOV, range, delay and braking profile"] --> WhatIf
    WhatIf --> Variant["Separate conditional artifact"]
    Card --> Consumer["Read-only evidence API<br/>Replayer and Q&A"]
    Record --> Consumer
    Variant --> Consumer
```

| What we built | Inputs and processing | Why |
| --- | --- | --- |
| **Local primary evidence card** | The archived-card builder reads the named local trajectory and labelled actions. The capability calculator ties contact and available kinematics to source inputs and keeps missing capabilities explicit. | A run label or trial number alone cannot establish identity with Payload. The primary card keeps the historical conclusion tied to the source that actually exists. [Archive builder](../scripts/build_phase_a_archived_card.py) · [Capability calculation](../app/analyzer/src/capability_analysis.py) |
| **Separate visibility and response evidence** | The visibility module checks what the available inputs say about detection, sensor opportunity and occlusion. The conditional analysis uses versioned profiles and exports separate files. If a target is already inside an assumed envelope on the first frame, its entry time is unknown. | The archive supplies motion. Sensor output, actual response latency and clear line of sight need independent evidence. Changing a profile measures sensitivity and preserves the primary verdict. [Visibility calculation](../app/analyzer/src/visibility_analysis.py) · [Conditional analysis](../app/analyzer/src/conditional_analysis.py) |
| **Evidence consumers** | The read-only API exposes indexed artifacts. The later Replayer attribution also has its own geometry check on the selected replay. | Readers can trace the archived card and the model run separately. [Evidence API](../app/dashboard/src/app/api/replayer-evidence/route.ts) · [Current attribution flow](PhaseB.md#liability-attribution-at-a-glance) |

### Still to resolve

- [ ] Capture run-bound detection, planner decisions and control/actuator timing. Vehicle-specific braking limits, grade, friction and occluder coverage are also still needed for stronger claims.
- [ ] Connect the separate `external_evidence` prototype to Replayer and Q&A once its inputs can be reviewed against a real run. [Input contract](PhaseA_evidence_inputs.md)
- [x] Trial 12152’s six-cluster Dashboard assessment was verified in Chromium. The accepted local card and the modeled braking report answer separate questions. [Phase B browser check](PhaseB.md#six-cluster-collision-check)
- [ ] Remote Payload round trip remains deferred. The local card belongs to its archived run.

## Whole-trial assessment

This section records earlier whole-trial experiments. The current dialog is Liability attribution, documented in [Phase B](PhaseB.md#liability-attribution-at-a-glance).

Replayer reuses the existing annotated action timeline and the numeric boundary-clearance entries in `context_medoid.md`. For C2, the archived clearance is 0.40 m at 10.20 s and 0.00 m at 10.70 s. The summary identifies the greater measured lateral contribution and provides the medoid context link. The assumption controls run the existing conflict and braking calculation. An earlier Chromium check with assumed 4.50 × 1.80 m boxes returned an Ego trigger at 9.30 s, response at 9.80 s, and 3.29 m stopping distance, and withheld the avoidance comparison. The verified esmini boxes below replace that estimate. Ego’s archived deceleration begins at 8.20 s.

Replayer sends the selected trial and its available actor poses to the local Analyzer. The server verifies indexed annotations against the run, trial and annotation SHA-256. It adds the run’s exported pass/fail result when available. The Analyzer deduplicates contact events, checks every actor pair for sampled overlap and path convergence, and retains source or replay time for each fact. A replay overlap uses assumed dimensions unless the run manifest binds the actor footprints and box-center convention to that trial’s exact motion hash. A missing or unreproduced baseline withholds avoidance comparisons. A verified baseline supports one-actor-at-a-time braking sensitivity.

The optional provider sees up to 18 compact evidence items and a list of missing evidence. Its response selects one to three existing evidence IDs. The Dashboard renders approved review questions and links rather than accepting free-text causation claims. Automatic approval review declined the live Gemini check because it would send selected trial evidence to that external provider with an environment credential. The local flow and response validation were exercised.

| Case | Verified output |
| --- | --- |
| C2 · 7342 | Ego and CuttingIn, derived contact at 10.70 s. Ego deceleration at 8.20 s. Indexed `esmini_9_1328.csv` matches the replay and reproduces contact at 10.697 s. |
| C0 · 8026 | Near miss and cut-in conflict at 9.70 s. No archived contact. |
| Non-medoid · 13060 | Exported pass and replay-derived approach measurements. No indexed collision or actor assignment. |

The C2 geometry check now uses the CSV named by the medoid index, `esmini_9_1328.csv`, SHA-256 `150d5ec3275ee427eb3182ff9cdfbc5f5b5bd8324770b3b210d9237eb08a4b9b`. Ego is 5.17 × 2.20 m and CuttingIn is 5.04 × 2.20 m. The exporter’s horizontal center offsets are 0, so the recorded pose is the box center. Shared replay poses match that file, and the boxes reproduce the archived contact at 10.697 s, within one 0.1 s sample of 10.70 s. The older 4.50 × 1.80 m assumption did not reproduce contact and is not used once this check passes.

With those verified boxes, perfect perception, 0.5 s delay and 5.0 m/s², Ego’s modeled trigger is **9.10 s**, the response is **9.60 s**, and the stopping distance is **3.04 m**. The earlier 9.30 s / 9.80 s / 3.29 m estimate used the smaller assumed boxes, so the conflict rule fired one sample later. The archived Ego slowdown remains at 8.20 s. Raising the assumed deceleration to 8.2 m/s² changes Ego’s stopping distance to 1.86 m and leaves the 8.20 s timeline in place. A mismatched actor name, missing dimensions, a non-zero center offset, or an unreproduced baseline still withholds the avoidance comparison.

The contact explanation uses synchronized tracked centers in the final 2.5 s before the archived event. It projects each actor’s displacement onto the reference actor’s lateral axis at the start of that interval and identifies the larger measured component only when there is stable, material lateral closure. For C2, between 8.20 s and 10.697 s, the center gap shrank from 8.05 to 2.96 m. CuttingIn accounted for about 2.25 m of lateral closure and Ego 0.11 m. This describes the approach geometry. Perception, lane priority and actual preventability need further evidence.

The verified C2 baseline also supports a lateral what-if for each actor. In each test, hold one actor’s lateral position at its starting value along that same fixed axis and retain its recorded forward motion and heading. Keep the other actor’s trajectory unchanged. Both individual tests removed sampled contact for this pair through 10.697 s. CuttingIn made the larger measured contribution, while contact in this geometry test was sensitive to both paths. The test establishes neither maneuver feasibility nor legal liability.

Verification passed 44 Analyzer tests, Dashboard TypeScript and four focused Dashboard tests. A local mock verified prompt invocation and JSON parsing. The two browser cases and the batch run used existing archived data.

The Batch 8 job produced 3,869 rows. The outcome export covers all of them. Motion is usable for 3,000 and unavailable for 869. One trial has indexed contact and three have indexed interaction annotations. The simplified sampled boxes found zero overlaps across this cohort. That is a limitation of the replay geometry and does not change the exported outcomes or indexed contact. Approach categories overlap across trials. The run found 2,982 lateral-approach trials and 81 crossing-approach trials. No batch model calls were made.

```bash
out=$(mktemp -d)
python3 scripts/analyze_trial_assessment_batch.py \
  --run results/batch8/3_cluster_s=0.8032 \
  --all-trials results/batch8/3_cluster_s=0.8032/analysis/odd/input/odd_all_trials.json \
  --motion data/paper_casestudies/case3/trajectories-249.zip \
  --output "$out/trials.jsonl"
wc -l "$out/trials.jsonl"
```

## Earlier pair comparison method

For each synchronized frame, the reference model exposes the target either through perfect perception or through a 2D FOV/range filter reapplied at every frame, without track persistence. A shared conflict rule projects both assumed vehicle footprints from their current speeds and headings for 2 s in 0.1 s steps. The first predicted overlap while the target is available starts the response clock. After the assumed delay, Ego switches at the next available sample to fixed-heading constant deceleration. The target follows its archived path. Report overlap at sampled times through the original contact horizon. A missing trigger or response sample yields an unavailable outcome.

The 5.0 m/s² preset cites VSCC Attachment 100 §5.2.1.2, PDF page 4. It is a minimum **brake command** for the specified test, while achieved deceleration is an assumption here. The default 120°/40 m and 0.5 s/1.0 s delay settings are illustrative. Vehicle size is assumed at 4.5 × 1.8 m. Historical detection, occlusion, actual brake response and legal liability remain undetermined. [VSCC 1150626 edition](https://www.vscc.org.tw/Home/Content/3505)

Trial 12152 starts inside the assumed envelope, but neither default configuration triggers a conflict while the target is eligible. With perfect perception, a 0.5 s delay and 5.0 m/s², the reference rule triggers at **12.9 s**, the modeled response starts at **13.4 s**, and the first sampled overlap is **14.2 s**. At the trigger sample the target is 7.61 m away at 169.12° relative bearing, outside the reference sensor’s ±60° horizontal field. The historical verdict is `insufficient_data`. The JSON export includes settings, provenance and method hashes for repeatability.

The Dashboard’s selection workflow uses the two actors’ replay pose series. It estimates each speed from the preceding pose and reports the earliest footprint overlap sampled for that pair. The export identifies the replay payload and includes the input samples. This path reports sampled geometry rather than a historical collision verdict. [Dashboard steps](PhaseB.md#editable-liability-attribution)

The selection API processed 24 configurations across Trials 8026 and 12152 with CuttingIn selected. Neither pose series had an overlap with the assumed footprints in its original sampled motion. Trial 8026 never triggered the conflict rule. For Trial 12152, perfect perception triggered at 12.9 s and achieved 5.0 m/s² produced modeled overlaps at 14.2 s and 14.5 s for delays of 0.5 s and 1.0 s. The archived 14.64 s collision below comes from separate indexed evidence. The replay estimate uses different footprint and sampling inputs.

The earlier indexed Trial 12152 check ran 12 combinations using archived speeds rather than Replayer speed estimates. The six 120°/40 m reference runs had no trigger. Perfect perception triggered at 12.9 s in all six runs:

| Assumed achieved deceleration | 0.5 s delay · first sampled overlap | 1.0 s delay · first sampled overlap |
| --- | --- | --- |
| 0 m/s² · hold speed and heading | No sampled overlap | No sampled overlap |
| 5.0 m/s² · VSCC command reference | 14.2 s | 14.5 s |
| 8.2 m/s² · project RSS reference | 14.1 s | 14.5 s |

Holding speed and heading changes Ego’s path from the archive. The 0 m/s² result cannot tell us whether historical braking contributed to the collision. The review should request run-bound perception and planner events, plus brake command and actuator feedback, before making any causal finding.

39 Analyzer tests passed, including delay and brake sensitivity, perception mode, later samples, missing frames and late response. Dashboard TypeScript and eight evidence/Q&A tests passed. Local HTTP checks returned repeatable results and rejected a wrong trial and an out-of-range delay. Run `PYTHONPATH=app/analyzer/src conda run -n analyzer python -m pytest -q app/analyzer/src/tests/test_collision_comparison.py`.

### Cited-share follow-up

The cited-share follow-up keeps the Phase A capability verdict, visibility status and assumed braking separate from the published rule lookup. Replayer links available capability evidence from the vehicle evidence cards. [Phase B boundary](LiabilityAttribution_Plan.md#10-other-phases)

## Appendix

| Status | Meaning here |
| --- | --- |
| `recorded` | Stored by the producing system. None for historical perception. |
| `derived` | Recomputed from identified inputs. Polygon contact; collision-speed sample. |
| `configured` | Bound to a captured run configuration. None for this archive. |
| `assumed` | Versioned sensitivity input. Cannot change the primary verdict. |
| `unavailable` | Not in the inspected evidence. Detection, delay, friction, grade, lane feasibility. |

Accepted artifacts also include [action.yaml](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/action.yaml) and [build_phase_a_archived_card.py](../scripts/build_phase_a_archived_card.py). Read-only capability and visibility endpoints do not change state.

**Conditional extension, not accepted as fact.** Profiles are illustrative: 120°, 40 m, 4.5 × 1.8 m, delays 0.5 s and 1.0 s, brake scenarios 0, 5.0, and 8.2 m/s². The other actor is inside the assumed FOV at the first frame, so entry is **left-censored**. Neither profile is a detection or an avoidability result. Line of sight stays `unavailable` until static and moving occluders are verified.

| Profile | File | SHA-256 |
| --- | --- | --- |
| 0.5 s | [demonstration-v1.r5.yaml](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/conditional_analysis.demonstration-v1.r5.yaml) | `a5a82c72d87b1341d968d7191bf263ef925cf5a3ebdd95c736aeb94cf6726a77` |
| 1.0 s | [demonstration-delay-1s-v1.r4.yaml](../results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/conditional_analysis.demonstration-delay-1s-v1.r4.yaml) | `d81a78460d235255f26fa483693de3f07cb2c7024a75d7d0d9040e29f44f552f` |

Local `GET /api/replayer-evidence?...&kind=conditional` returned both profiles for this trial and HTTP 409 for a mismatched trial or cluster. `external_evidence` from [phase_a_inputs.py](../app/analyzer/src/phase_a_inputs.py) is stored separately and is not yet shown in Replayer or Q&A. Input format limits are in [PhaseA_evidence_inputs.md](PhaseA_evidence_inputs.md). Trajectory SHA-256 `9f1de6cee9de52fb1544fdd58b0cba84dbdfddcb27648c0eeee48ca4c6716371`. Action SHA-256 `2e1e4c2198302a05c68d580e2a1d0ad949a25e0abcc0312764d03f2cb8a84dec`.

**Exclusions.** Remote Payload Trial 12152 is a different simulator run. Do not write local artifacts onto it. Sensor, planner, control, actuator, friction, grade, and legal responsibility remain unavailable.

Phase B may label only structured intervals and must show `derived`, `assumed`, or `unavailable`. It must not render “detected,” blame, certification, or avoidability from these archives.
