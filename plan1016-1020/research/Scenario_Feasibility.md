# Can more OpenSCENARIO cases become new Payload batches?

17 December 2026 · [Audit](../evidence/Batch8_Audit.md) · [Legal sources](Evidence_and_Liability.md) · [Study design](../Research_Roadmap.md)

**Yes, provided a scenario passes three separate tests.** The simulator must execute it and expose the necessary state. The Ego stack must actually receive the relevant inputs and follow a valid route. The recorded results must survive upload, retrieval, analysis and replay. The repository contains a path for each stage. No new case has yet passed this complete chain in this investigation.

## 1. What is already available?

I called [load_archive](../../app/analyzer/src/scenario_comparison/manifest.py) for 8 and 9, which checks template, map, case archive and parameter/KPI identities against [archetypes.py](../../app/analyzer/src/scenario_comparison/archetypes.py). I joined the Batch 8 trial keys to the top-level keys in `rawTrajectories.json` inside `data/paper_casestudies/case3/trajectories-249.zip`. These counts describe a local archive snapshot.

| Source | Trials | Collision KPI positive | Speed range, m/s | Start delay range, s |
|---|---:|---:|---:|---:|
| Batch 8, Case 3 | 3,869 | 1,771 | 2.00–4.00 | 3.70–4.70 |
| Of those, IDs with local archived motion | 3,000 | 1,361 | — | — |
| Of those, IDs missing in that motion zip | 869 | 410 | — | — |
| Batch 9, Case 2 archive | 2,980 | 1,234 | 7.00–14.00 | 1.00–8.00 |

All 3,000 motion keys matched. The 1,639 negative-KPI paths and the 1,361 positive ones can support an eligibility audit. A KPI is not verified geometric contact, a full recording or a corresponding scenario file. A missing zip key does not exclude another verified source.

I iterated all entries in the motion archive. For every trial, Parking stayed at one x/y location, all supplied s fields were zero, and every Ego width and length was zero. These observations concern the motion zip alone. The [geometry audit](../evidence/Batch8_Audit.md#31-would-the-choice-of-vehicle-dimensions-change-contact) found usable dimensions in the source esmini CSV. Never consume zero dimensions as physical values.

**Correction after checking the motion archives.** The local template files and maps have identical hashes across Cases 2 and 3. The archived scenario references, recorded participants and encounter geometry differ. The [three-batch audit](../evidence/Batch_Selection.md) supersedes the earlier same-template interpretation for behavioral comparisons. Preserve the historical parameter analysis as a record of its inputs. Withhold any claim that speed alone distinguishes the two batches or that the local cut-in XML explains Batch 9. See the [implementation plan](../Implementation_Plan.md) for the decision on new simulation.

### A concrete source mismatch

[scenario_traffic.py](../../app/analyzer/src/scenario_traffic.py) reads the trial index from the trial pack and looks for `scenario_<index>.xosc`. I enumerated the entities in all 650 such local files in `simulation/ros/.cache/scenario_search/records`. 551 have Ego and Oncoming. 99 include Parking, Opposite and background cars. **None declares CuttingIn.** Of six reviewed folders, the expected files for 7021 (985), 7342 (1328), 8026 (2070), 8036 (2081) and 11992 (2902) were absent. The file for 7300 (1283) exists but belongs to the other entity set. A successful file lookup can be worse than a transparent unknown.

Use the key (batch, scenario digest, map digest, concrete parameter digest, trial ID, Ego build, run ID, recording digest, clock transform). Maintain explicit aliases for **that source only**. Check the initial geometry and parameters. The Case 3 [template](../../data/paper_casestudies/case3/scenario3.xosc) uses Idling where the exported tracks use Parking. The archive manifest locks the former. The label correspondence needs its own evidence. A read-only consistency check rotated initial CuttingIn minus Parking into the parked heading frame. The residual from the template displacement (−5v − 30, 8) m, with v the trial’s OncomingSpeed, was below 0.013 m across the 3,000 available records. This supports identity at initialization only. Never silently replace an unmatched filled scenario with a different batch’s file.

### What makes CuttingIn move?

Read the actions and all ancestor conditions together. The template contains:

1. `StartValidAct` uses Ego reaching a world position (588.95, 167.54), tolerance 1 m, rising edge and 0.1 s delay.
2. The moving event waits on that act’s running state and the sampled `OncomingStartDelay`. It commands the scenario speed. Trial 7342’s archived speed and delay are 3.278 m/s and 3.943 s. The template default is not the trial value.
3. `CutInEvent` tests an entity-coordinate longitudinal free-space distance with Idling triggering and CuttingIn referenced, rising edge below 30 m. Its lane offset changes by −3.6 m with sinusoidal dynamics and a 2 m/s² lateral acceleration parameter. This is an offset action. There is no recorded driver deliberation in that condition. See [ASAM RelativeDistanceCondition](https://publications.pages.asam.net/standards/ASAM_OpenSCENARIO/ASAM_OpenSCENARIO_XML/v1.3.1/generated/content/RelativeDistanceCondition.html). An Ego–CuttingIn Euclidean center gap would evaluate a different predicate.

**Three clocks disagree if treated as one.** In 7342 the analysis annotation starts at 3.50 s. CSV track 1 stays at (618.342, 142.387) and 0 m/s through 3.80 s. The 3.90 s sample has changed position and reports 1.455 m/s. These are directly checkable [CSV rows](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/raw/trajectory.csv). Neither timestamp proves when a simulator event fired. The delay is relative to another act, and the exported observation clock may be rebased. Preserve annotation interval, first observed movement and executed trigger time separately. Investigate smoothing, extraction time and clock alignment before diagnosing the model.

## 2. Which scenarios can be reused?

The following are candidates from source and file inspection. “Local” means files exist. “External” means I reviewed source documentation or XML. No external bundle was installed or simulated.

| Priority and source | Asset and design use | Reuse and missing test |
|---|---|---|
| 1. Existing HCT / Batch 8 | Cut-in, pass, yield, adjacent-lane contact, rear contact, parked obstruction. The [HCT map](../../simulation/ros/src/scenario/data/resources/xodr/hct_6.xodr) matches the archived map byte for byte | First validate white versus yellow marking and lane assignment offline. Check permissions before redistributing lab assets |
| 2. Local [esmini examples](../../simulation/ros/src/esmini/resources/xosc) | `cut-in_simple.xosc`, `cut-in_interactive.xosc`, `alks_decelerate.xosc`, `ltap-od.xosc`, `pedestrian.xosc` and `highway_merge.xosc` give simple, interactive, left-turn, pedestrian and merge tests | Keep their own catalogs and map references. A successful example replay validates the reader. Establish external Ego control and semantic-map compatibility separately |
| 3. Local [HCT configurations](../../simulation/ros/src/scenario/data/scenario_config_hct.json) | 07 straight, 08 right, 09 left and 12 flashing. Reuse known roads and a pre-existing ROS signal model | The local ITRI XOSC folder lists 00–06. Do not promise a matching 07–12 XML pack. Audit the ROS producer and per-head state first |
| 4. [Official esmini traffic light file](https://github.com/esmini/esmini/blob/master/resources/xosc/traffic_lights.xosc) and [raw XML](https://raw.githubusercontent.com/esmini/esmini/master/resources/xosc/traffic_lights.xosc) | XML revision 1.3 requests `fabriksgatan_traffic_lights.xodr`, catalogs, vehicle light 1 and pedestrian lights 2 and 3. A yellow event references Ego’s distance to a lane position | Best independent test of event export and trigger dependence. [Project license and third-party terms](https://github.com/esmini/esmini) require an asset review. Use a separate compatible build. Replace the position trigger with a controlled clock for an independent yellow-onset experiment |
| 5. [ASAM OpenX examples](https://github.com/asam-ev/ASAM-OpenX-Examples), [esmini CI subset](https://github.com/esmini/OpenSCENARIO_XML_examples) and [ASAM XML Section 10.10](https://publications.pages.asam.net/standards/ASAM_OpenSCENARIO/ASAM_OpenSCENARIO_XML/v1.3.0/10_scenario_creation/10_10_traffic_signal.html) | Signalized T intersection assets and a worked X-junction controller example. Use to test mapping of approaches and conflicting movements | Distinguish map assets from executable stories. The CI subset documents ASAM example terms. Verify the selected release and individual assets. A standard-valid controller may be unsupported by the installed player |
| 6. [BMW ALKS interpretations](https://github.com/arauschert/OSC-ALKS-scenarios) | OpenSCENARIO templates and parameter distributions for automated lane keeping, with esmini instructions | README License section identifies MPL-2.0 for the scenario bundle and separate schema terms. Useful reproducible longitudinal control. Regulatory tests and Taiwanese crash allocations have different targets |
| 7. [DriveInsight](https://github.com/Drive1nsight/driveinsightD) and [SCTrans](https://seclab-fudan.github.io/SCTrans/) | CCTV-derived intersection trajectories with paired XOSC/XODR, and a transformation project reporting 1,900+ scenarios on 406 maps | Verify per-file use, sharing terms, phase labels and maps. SCTrans describes a sharing protocol. Never assume redistribution, closed-loop agents or recorded lamp state. Use only after a simple HCT test passes |

**Suggested first additional batch.** One mapped HCT approach with a known stop line, one verified movement signal, no background traffic and controlled yellow onset. Keep a no-traffic red/green control. If the controller cannot observe the lamp, use a scripted Ego as an explicitly labelled analyzer test. Do not publish that result as ITRI behavior. A separate batch must represent traffic on a new map or a substantially different controller.

## 3. A version issue and a reusable ROS path

The local HCT map contains 93 dynamic signals of type 1000001, 29 of type 1000011 and 120 `solid solid` yellow road-mark records. These counts refer to XML elements. They do not count uniquely controlled movements or valid crossings. A literal search for `TrafficSignalStateAction`, `TrafficSignalController` and `TrafficSignalStateCondition` across 56 example files, 31 scenario-data files and three archive XOSC files found no matches. Dynamic signal state could still come from ROS or another external source.

* The bundled `libesminiLib.so` contains version string `v2.33.2`. The [upstream release notes](https://github.com/esmini/esmini/blob/master/release_notes.md) list initial traffic light support, state actions, conditions and OSI reporting in 2.56.0 on 4 December 2025. This is a compatibility warning. Verify the binary actually loaded inside the container, including local patches. Keep a parallel test build and a regression replay before changing any shared binary.
* [The ROS intersection unit](../../simulation/ros/src/scenario/src/unit/unit_signalized_intersection_model.cpp) already subscribes to `traffic_light_status_fake`, loads a semantic map and reads red, yellow, green and flashing states. Its callback reads the first light and applies a common state, and accesses the first element after an empty check without returning. Verify empty messages and independently controlled heads before trusting it. A subscriber alone does not prove a publisher or planner input exists.
* [The map light file](../../semantic-maps/data/hct_logistic/traffic_light.json) and OpenDRIVE use separate identifiers. Explicitly map movements and stop lines. [Payload Observations](../../app/payload/src/collections/Observations.ts) contains motion and lane information. I found no synchronized per-head phase history in that collection or the reviewed CSVs. Log source, signal ID, movement, state, validity interval, execution timestamp and reception timestamp. Keep commanded, displayed and perceived state distinct.
* Read [OpenDRIVE signal placement](https://publications.pages.asam.net/standards/ASAM_OpenDRIVE/ASAM_OpenDRIVE_Specification/v1.9.0/specification/14_signals/14_01_introduction.html) and [markings](https://publications.pages.asam.net/standards/ASAM_OpenDRIVE/ASAM_OpenDRIVE_Specification/v1.8.1/specification/11_lanes/11_08_road_markings.html) as references. Validate each input against its declared version. Match approach, orientation, lane validity, signal group, route and station. Do not attach the nearest lamp by Euclidean distance.

## 4. Yellow-light analysis

[Taiwan Art. 206 and 211](https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=K0040014) distinguish steady yellow warning, red prohibiting entry or crossing the line, permitted arrow movements and flashing yellow caution. [Art. 231 timing table](https://www.laws.taipei.gov.tw/Law/File/0000372609) gives 3, 4 and 5 s for limits up to 50, 51–60 and at least 61 km/h, plus at least one second of all-red with additional timing guidance. Check the applicable version and actual phase trace. A nominal duration is insufficient evidence of what the car saw. All-red is not additional permission to enter.

D. C. Gazis, R. Herman and A. A. Maradudin, [The Problem of the Amber Signal Light in Traffic Flow](https://doi.org/10.1287/opre.8.1.112), *Operations Research* 8(1), 1960, pp. 112–132, analyze approach speed and timing conditions producing a dilemma zone. I could verify the publisher abstract. The equations below follow elementary constant-acceleration kinematics and the [local research note](../../simulation/notes/signals-maps-and-new-simulation.md), with assumptions stated explicitly. They are a screening experiment.

At yellow onset measure path distance d from the **front** of Ego to the stop line, speed v, actual remaining yellow Y, response lag τ, plausible braking magnitude a > 0 and distance W from line to conflict-zone exit plus vehicle length. On a level road at constant speed during reaction and constant braking thereafter:

- Stop margin = d − vτ − v²/(2a). A nonnegative value permits stopping under those assumptions.
- Entry margin = vY − d. A positive value predicts entry before red at unchanged speed. At the boundary account for time and position uncertainty.
- Conservative clearance margin = vY − d − W. Requiring the rear to exit before red is a study criterion stricter than checking entry. Track the start of conflicting green separately.
- Report stop and clearance as two independent flags. Both feasible is an option zone. Neither feasible is a physical dilemma under those bounds. Behavioral Type II indecision is estimated from a distribution of actual choices, not from those two flags.

**Worked example, hypothetical.** For 10 m/s, 3 s yellow, 1 s lag, 3 m/s² deceleration and W = 15 m, the stopping threshold is 26.67 m and the conservative clearing threshold is 15 m.

| d | Stop margin | Entry margin | Rear-clear margin | What the analyst can say |
|---:|---:|---:|---:|---|
| 12 m | −14.67 m | +18 m | +3 m | Constant speed clears in the simplified model. Check downstream occupancy |
| 22 m | −4.67 m | +8 m | −7 m | Entry before red differs from full clearance. Neither preferred bound passes |
| 35 m | +8.33 m | −5 m | −20 m | Stopping is physically available under the selected bounds |

At 22 m a lag of 0.7 s and deceleration of 4 m/s² instead give a +2.5 m stopping margin. This reversal is a reason to expose sensitivity. Before attributing fault, check queue blockage, reaction opportunity, following traffic, friction, grade, speed limits, route curvature, vulnerable users and signal visibility. If a relevant condition is missing, preserve unknown. A need for greater acceleration in a hypothetical clearance calculation cannot justify recommending acceleration. An analyst may test a bounded alternative in simulation after legal and conflict constraints are specified.

## 5. How a new batch would reach the dashboard after approval

| Gate | Work and existing entry points | Evidence required before continuing |
|---|---|---|
| A. Package | Pin XML revision, asset hashes, all catalogs, controller, map origin and units. Check runtime support, routes, reference points and signal IDs. Resolve the trial’s concrete values before launch | One known pass, stop and deliberate invalid input. A silent unsupported action fails this gate |
| B. Instrument locally | Compare outgoing phase changes, controller receipt, vehicle pose and clip timestamps. Record a nonzero station, lane-boundary ID and uncertainty | A red/green pair with identical geometry. An injected missing phase must become unknown. Repeat the same seed to estimate timing noise |
| C. Isolated Payload project | Register [OpenDrives and OpenScenarios](../../app/payload/src/collections), [Scenario](../../app/payload/src/collections/Scenarios.ts), parameters, constraints, validity, observation window and KPI. Bind Ego, session and a finite [sampling](../../app/sampling/README.md) configuration to a fresh [Batch](../../app/payload/src/collections/Batches.ts) | Confirm write access, isolated storage, rollback and a three-trial cap. The collection default is 5,000. Never inherit it for this pilot |
| D. Run and reconcile | [Mission Control](../../app/simulation/src/orchestrator.py) prepares a ROS launch with batch and sampling endpoint. [Scenario search](../../simulation/ros/src/scenario_search/src/scenario_search/single_parameterized_scenario_search.py) handles simulation artifacts. [Sampler](../../simulation/ros/src/scenario_search/src/scenario_search/scenario_sampler.py) handles observations. Retain [manifests and logs](../../app/simulation/docs/mission_control_artifacts.md) | Read back every trial, parameter, DAT, event and observation. Compare first/last frames and signal changes with local files. Verify the new phase sidecar or schema relation before increasing volume |
| E. Analyze | Register batch/map and trial identity in [dataset config](../../app/analyzer/src/dataset_config.py) and all relevant readers. Inspect [Analyzer clustering](../../app/analyzer/src/controller.py), dashboard axis names, map assets and capability gates | Re-open a saved trajectory analysis from Payload. Confirm projection, map alignment, clustering membership, medoid, pair and replay all use the same run and clock. A saved document is separate from trial records |
| F. Extend | Use a balanced grid before adaptive boundary sampling. For example 3 approach speeds × 4 onset distances × 2 repetitions = 24 diagnostic trials. Include separate fixed green/red controls | Verify actual onset distance. If triggered by Ego, counterfactual reruns must re-evaluate it. Estimate temporal repeatability and inspect every failure. This is a feasibility pilot, too small to claim cluster stability |

The [prior Payload audit](../evidence/Payload_Audit.md) reported metadata access and failures retrieving DATs in October. It is historical evidence only. No remote write test or credential check was needed for this report. If staging is unavailable, stop at local feasibility. Do not mix exploratory simulations into Batch 8.

## 6. Generalization ladder

Test a fixed approach first, then a leader blocking the exit, following traffic, a protected arrow, a permitted turn with pedestrian, a flashing intersection and finally inconsistent or missing state. In parallel, vary only the active boundary among broken white, double white, double yellow and a legal opening. For each pair, hold kinematics constant when testing the rule reader and rerun the controller when studying changed behavior. A counterfactually edited signal label tests software sensitivity only. It is not evidence of how Ego would react. Only the first signal and marking controls are recommended for the initial thesis extension.
