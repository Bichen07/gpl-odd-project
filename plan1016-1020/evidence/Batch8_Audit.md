# What the new single-trial output preserves and loses

17 December 2026 · Working-tree audit · [Investigation plan](../archive/Investigation_Register.md) · [Sources and law](../research/Evidence_and_Liability.md) · [Scenario feasibility](../research/Scenario_Feasibility.md) · [Thesis and implementation decisions](../Research_Roadmap.md)

**Keep the notes-only presentation. Change what counts as evidence.** The new file solves sentence duplication. It still encourages an unsupported motive, loses the timeline in a downstream reader, and can choose a percentage through an instruction that encodes a contested interpretation. A more capable generator could faithfully reproduce every one of these problems.

This is a read-only review of a changing working tree. No prompt, application code, saved analysis, simulation, or Payload record was changed. The examples below are proposed reviewer labels. They have never been substituted for model output.

## 1. Which version was reviewed?

I read [the existing card investigation](../../documents/replayer-card-evidence.md) in full. Its Kim discussion is useful. Its 20-word budget, examples, highlight behavior and older 7342 note at 8.2 s describe earlier revisions. The current [single-trial prompt](../../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) permits 25 words for closed-loop notes. [selectedAnalysis.ts](../../app/dashboard/src/app/api/trial-assessment/selectedAnalysis.ts) separately filters notes longer than 180 characters. Neither limit establishes readability.

The run is [Batch 8, three clusters](../../results/batch8/3_cluster_s=0.8032). I parsed every matching `cluster*/trial*/output/*analysis.yaml` in this run. Counts refer to saved events rather than video frames. A blank status means the field was absent.

| Trial | Archive outcome in these outputs | Events | Shared descriptions | Agent notes | Saved liability status |
|---|---|---:|---:|---:|---|
| [7342 medoid](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/output/trial7342_medoid_analysis.yaml) | Collision | 8 | 0 | 11 | assigned |
| [7021](../../results/batch8/3_cluster_s=0.8032/cluster0/trial7021/output/trial7021_analysis.yaml) | Collision | 6 | 6 | 12 | assigned |
| 8026 medoid | Safe | 13 | 13 | 0 | insufficient_evidence |
| 7300 medoid | Safe | 12 | 12 | 0 | — |
| 8036 | Collision | 8 | 8 | 0 | assigned |
| 11992 | Collision | 9 | 9 | 0 | assigned |

SHA-256 for the audited YAML was `f5ba0819dd48427482f9aca5a87678f1042b3c2a923c7598f901124ba69d1704` for 7342 and `e2bcc2feb34da2874aa84d6acf30021026db940a6d838a37b20ffe4d409ac84e` for 7021. These six convenience cases establish compatibility requirements. They cannot estimate population accuracy. The difference between 7021 and 7342 confounds trial, schema and generator settings.

## 2. What actually changed at each time?

I matched the saved events to [7342 context](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/processed/context_medoid.md) and [track samples](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/raw/trajectory.csv). Seven of eight Ego notes contain “because”. Four early entries rely on the same closing relation. A closing gap accompanies both acceleration and deceleration. The observation is informative about the encounter but cannot distinguish these explanations of controller choice.

| Time in replay | Evidence or issue | Proposed decision for the compact view |
|---|---|---|
| 1.70 s | Ego acceleration begins. No new conflict is established by this fact alone | Keep as indexed motion. Show only if it establishes an important approach transition |
| 3.50 s | Annotation begins. Track 1 remains stationary through 3.80 s and first moves at the 3.90 s sample | Give CuttingIn its own departure note if it changes the approach. Suppress the redundant Ego continuation. Do not label this the executed scenario trigger |
| 5.40 and 7.40 s | Acceleration and its end repeat the closing relation | Keep in detail. Promote only when a new risk or encounter phase is independently identified |
| 8.20 s | Ego 7.571 m/s, other speed 3.308 m/s, center distance 8.1 m, footprint gap 3.6 m | Ego card **Begins slowing. CuttingIn is ahead-left and the gap is closing.** No need for a second card merely to expose the pair |
| 9.70 s | The labelled deceleration interval ends. Longitudinal overlap, 4.1 m center distance and 1.2 m footprint gap | Ego **Now alongside CuttingIn.** CuttingIn **Moves toward Ego’s lane.** Verify the lane geometry before using “lane”. Otherwise say **Moves closer on Ego’s left.** |
| 10.50 s | 0.1 m reported clearance, only 0.197 s until contact | Keep this distinct evidence sample for inspection. Avoid flashing a new sentence for a fraction of a second |
| 10.697 s | Verified contact, left bearing 104.6°, speeds 4.38 and 3.38 m/s | Ego **Side contact with CuttingIn on the left.** Separate the measured bearing, inferred configuration, and uncertain surface |

Two further traps matter. “Finishes decelerating” describes an annotation boundary. Speed still falls from 5.56 to 4.376 m/s between 9.7 s and contact. “Brakes released” would require a control signal. The contact narrative names specific front and rear-left surfaces even though `open_questions` says the exact patch was unmeasured. Bearing is measured from one reference point. It cannot alone establish which corners touched. Reject unsupported specificity even when other fields acknowledge uncertainty.

**7021 is a regression test for changing relevance.** The [older context](../../results/batch8/3_cluster_s=0.8032/cluster0/trial7021/processed/context_trial7021.md) and output identify a turn at 7.1, slowing at 8.3, a close pass, Parking alongside at 17.4 and a rear contact with CuttingIn at 19.45 s. At 7.1 CuttingIn occurs as both actor and related agent. At 10.2 the sentence cites a 1.0 m gap from the earlier near-miss context. The 10.2 sample gives about 0.5 m footprint clearance. A center gap can increase as body clearance falls. Require a sample identifier, metric definition and time for every quantity. Parking should remain a possible counterpart at 17.4 even with no sentence of its own. The final collision cannot retroactively determine every earlier counterpart. Cluster 0 has a safe medoid but this member collided.

## 3. A small map experiment already changes the legal question

The six raw CSV files contained **3,390 rows** in total. Every `s` and `lane_offset` entry was 0.0 despite changing positions. These fields are unusable for direct station lookup in this export. Querying a marking at s = 0 could select the wrong restriction.

I inspected the [archived OpenDRIVE](../../data/paper_casestudies/case3/hct_6-1.xodr) and projected the 7342 CuttingIn reference point onto road 23. This road has 14 line geometries and one lane section. For each line with origin p, tangent u and length L, compute q = clamp((position − p) · u, 0, L). Choose the segment with smallest residual to p + qu. Station is segment start s plus q. Signed lateral coordinate t uses its left normal. For positive lane 1 the outer border b is the lane offset plus lane 1 width, each evaluated with the active piecewise cubic and its own local origin. The numbers below are metres, rounded only after calculation.

| Replay time | CSV lane ID | Projected s | t | b | t − b |
|---|---:|---:|---:|---:|---:|
| 9.70 | 1 | 42.278 | 2.850 | 3.115 | −0.265 |
| 9.90 | 1 | 41.622 | 3.032 | 3.115 | −0.083 |
| 10.00 | 1 | 41.294 | 3.124 | 3.115 | +0.009 |
| 10.20 | 1 | 40.638 | 3.308 | 3.115 | +0.193 |
| 10.697 | 1 | 39.010 | 3.750 | 3.115 | +0.636 |

**Finding.** The projected reference point switches sides of the lane 1/2 border between samples even though the recorded lane ID remains 1. Lane 1’s outer mark changes from double solid white to broken white at s ≈ 14.312 m. The observed range is in the broken white section. Road 23 also has a double solid yellow center marking on lane 0. Assigning that center marking to this interaction just because the road has one would be a false association. See [OpenDRIVE Section 11.8, lane boundary and sOffset](https://publications.pages.asam.net/standards/ASAM_OpenDRIVE/ASAM_OpenDRIVE_Specification/v1.8.1/specification/11_lanes/11_08_road_markings.html).

**Limit.** This is a geometry diagnostic on a straight road. Check the exported origin, map registration, uncertainty, direction of travel and footprint before declaring a lane crossing. A +9 mm residual is too small to establish a precise crossing instant. A scenario lane-offset command, a reference point crossing a boundary, a lane-change maneuver and a failure to yield are four separate propositions. This case warrants review of the lane-change and side-interval alternatives. It proves neither liability percentage.

### 3.1 Would the choice of vehicle dimensions change contact?

**Yes.** The [archived recording resolver](../../app/analyzer/src/archived_trial_motion.py) using the Case 3 index maps dashboard trial 7342 to `esmini_9_1328.csv` and 7021 to `esmini_9_985.csv`. The dashboard batch and embedded CSV batch number differ. Use the resolver and identity checks, never a filename constructed from the dashboard number. Check the original source separately from the matching XML.

| 7342 vehicle | Motion zip width × length (m) | [Pack metadata](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/raw/cluster.json) | Matched esmini CSV |
|---|---:|---:|---:|
| Ego | 0 × 0 | 2.20 × 5.17 | 2.20 × 5.17 |
| CuttingIn | 2.20 × 5.04 | 2.00 × 4.50 | 2.20 × 5.04 |
| Parking | 2.50 × 6.04 | 2.00 × 4.50 | 2.50 × 6.04 |

I held both centers and headings fixed at the original CSV samples, kept Ego at 2.20 × 5.17 m, and changed only CuttingIn’s dimensions. For each rectangle rotate the four corners (±length/2, ±width/2) about the center by the recorded heading. If no edge normal separates the polygons, report zero unsigned gap. Otherwise minimize vertex-to-segment distance in both directions. I used the trailing CSV width and length fields as read by [inspectEsminiCsv](../../app/dashboard/src/app/api/trial-assessment/evidence.ts). This is a planar test at the listed samples, with no continuous-contact or legal determination.

| Trial and time | Gap with 2.00 × 4.50 m (m) | Gap with 2.20 × 5.04 m (m) |
|---|---:|---:|
| 7342 at 8.20 s | 3.716 | 3.589 |
| 7342 at 9.70 s | 1.301 | 1.201 |
| 7342 at 10.50 s | 0.326 | 0.149 |
| 7342 at 10.697 s | 0.159 | 0.000 |
| 7021 at 9.70 s | 1.195 | 1.007 |
| 7021 at 10.20 s | 0.656 | 0.467 |
| 7021 at 19.45 s | 0.264 | 0.000 |

Thus the smaller assumed car would miss both recorded contacts at the tested instants. The existing context values agree with the original CSV calculation after rounding. The current [selected assessment route](../../app/dashboard/src/app/api/trial-assessment/route.ts) already tries to bind verified CSV footprints. This experiment identifies a reproducibility risk for other readers, not evidence that the saved contact is wrong. Require each consumer to expose its geometry source and check both positive and negative controls. The clearance difference at 10.50 s also straddles the avoidability module’s 0.20 m threshold, although a single sample cannot certify the entire maneuver.

## 4. Where the new file goes

| Reader or stage | Observation in the working tree | Required check before any rerun |
|---|---|---|
| [Control metadata](../../app/analyzer/src/scenario_traffic.py), [prompt assembly](../../app/llm_pipeline/python/llm_pipeline/split_analysis.py) | `agent_control_markdown` appends information during assembly. A saved context Markdown file alone cannot reconstruct the request. Index-only lookup can attach the wrong scenario. | Save the assembled input hash, resolved controller source and time origin. See [scenario checks](../research/Scenario_Feasibility.md). |
| [Selected analysis](../../app/llm_pipeline/python/llm_pipeline/selected_medoid_analysis.py) and standalone split generation | Selected analysis requires Ego and removes the three old presentation fields. Split analysis also renders model YAML through separate code | Run the same fixtures through both paths. Permit an NPC-only event without inventing Ego’s rationale. Flag invalid notes before any display filtering |
| [Replayer input](../../app/dashboard/src/app/api/trial-assessment/selectedAnalysis.ts) and [card helpers](../../app/dashboard/src/app/replayer/actorHighlights.ts) | The primary normalizer accepts Ego text from notes or description, then returns a blank label. The legacy description reader and actor inference use different contracts. Without a label or role list, ordinary notes cannot reliably identify the pair for click details | Retrieve measured counterpart IDs from the event link. Require arrow and gap detail tests independently of card visibility. Include legacy prose-only files |
| [Medoid reader](../../app/llm_pipeline/python/llm_pipeline/cluster_cards.py) | `medoid_card_block` takes only `description` and truncates each entry to 160 characters. Direct invocation on the three run folders returned text for C0 and C1 and **timeline: n/a** for C2 | Derive a chronological compact view from notes with vehicle names, falling back to old descriptions. Do not write duplicate prose into new YAML |
| [Pair and cluster generation](../../app/llm_pipeline/python/llm_pipeline/split_analysis.py) | Near lines 1098–99 both medoids are inserted for a pair. Near 1267 the cluster reads its own medoid. [Label review](../../app/llm_pipeline/python/llm_pipeline/cluster_label_reviewer.py) also calls this helper | Assert all eight timestamps survive in the current C2 fixture. Inspect c0–c2 and c1–c2 assembled inputs and use c0–c1 as a control. Existing cached narratives remain historical |
| [Liability instructions](../../app/llm_pipeline/prompt_templates/combined_liability_section.txt) and [validation](../../app/dashboard/src/app/api/trial-assessment/modelLiability.ts) | A single request can see both short answers and allocation instructions. The latter prescribe a split when both lateral speeds point inward. The validator checks row, item, page, roles and arithmetic | Hide allocation instructions during observation generation in the controlled comparison. Independently audit each predicate. Keep the uncoupled baseline |

The numerical clustering and the prose describing clusters have different dependencies. Changing this reader should preserve trial membership, medoids, projections and silhouette scores when inputs and seeds are fixed. Test that invariant. The calls above show missing prompt context today. They do not demonstrate that a previously saved pair answer is wrong.

## 5. Replayer inspection after the latest edit

I loaded the local case-study zip in Batch 8 at 1600 × 1000 using headless Chromium, selected the three-cluster run, searched for 7342, inspected all eight marker targets, and sampled playback. The test used local archive substitution and compatibility polyfills for older Chromium. The Trial analysis toggle was on. There was no separate Vehicle cards toggle. Highlight metadata stayed empty. I would keep that simplification.

![The right card is covered during loading at 9.70 seconds](replay-review-7342-9.70.png)

The map showed velocity arrows, two independent cards and leader lines. The motion-availability notification obscured the right card during this capture. A development issue badge was also present. Use an existing toolbar status icon for the availability message and preserve the map footprint. Keep speed arrows on one scale, with a distinct stationary symbol and precise units on demand. Avoid separate floating captions and permanent outlines.

![Crowded timeline near impact](replay-review-time.png)

The 10.50 and rounded 10.70 targets were 12 px wide, only 5.39 px apart. Both automated center clicks needed keyboard fallback. Playback showed the 9.7 note at 10.068, then no card at 10.803 while the clock continued past 13.9. This sampling does not show whether an intermediate frame was rendered. It does show that a viewer can easily miss the end.

[Replayer source](../../app/dashboard/src/app/batch/%5Bid%5D/_tabs/explore/components/dock/panels/Replayer/index.tsx) still selects the most recent note for up to 2.5 s. This is card persistence, separate from highlighting. `timelineMaxSec` scans loaded trajectories. Use the last displayed sample for single-trial playback, the latest selected end for comparisons, and freeze each shorter pane with a clear end state. Keep the exact 10.697 s for analysis. Stack closely spaced targets vertically on the same clock, preserve keyboard access, and let a click pause at the exact sample. Do not add a highlight-duration control. Test 100%, 125% and narrow panes before choosing a word or line limit.

## 6. Reproduction and limits

Run from the project root in a Python environment with PyYAML. This check only reads saved files.

```bash
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=app/llm_pipeline/python:app/analyzer/src python3 - <<'PY'
from pathlib import Path
import csv, yaml
from llm_pipeline.cluster_cards import medoid_card_block
root = Path("results/batch8/3_cluster_s=0.8032")
for cluster in sorted(root.glob("cluster[0-9]*")):
    print(cluster.name, (medoid_card_block(cluster) or "").split("- timeline: ")[-1][:60])
    for file in sorted(cluster.glob("trial*/output/*analysis.yaml")):
        events = yaml.safe_load(file.read_text())["decision_timeline"]
        rows = list(csv.DictReader((file.parents[1] / "raw/trajectory.csv").open()))
        print(file.name, len(events), sum(bool(e.get("description")) for e in events),
              sum(len(e.get("agent_notes", [])) for e in events), len(rows),
              {key: len(set(r[key] for r in rows)) for key in ("s", "lane_offset")})
PY
```

No model comparison, adjudicated liability label, human comprehension study or new simulation was produced. The proposed event labels require independent review. The screenshots document one local layout, with the original application’s temporary messages visible.

## 7. Does the extracted action start when the car moves?

**Read-only sensitivity check, 17 December 2026.** The six packs in section 1 all have a CuttingIn track (ID 1) that starts at rest. At the first saved `ACCELERATE` start its recorded speed was **0.000 m/s in all six**. The first sample above 0.1 m/s occurred 0.4–0.5 s later (median 0.4 s). Using 0.3 m/s, the project's stopped-speed threshold, gave the same first samples here. These are observations at the recording frequency. Neither threshold reveals the instant a controller issued a command.

All times below are seconds on each pack's local trajectory clock. W is the width in samples of the centered mean used before differencing. “None” means no retained `ACCELERATE` interval anywhere on this track. W7 reproduced all six saved first starts.

| Trial | W1 / W3 | W5 | W7 saved and reproduced | W9 | Last sample of initial STOPPED label | First raw speed > 0.1 m/s |
|---|---|---:|---:|---:|---:|---:|
| 7021 | None / None | 3.9 | 3.8 | 3.7 | 4.1 | 4.2 |
| 8026 | None / None | 4.0 | 3.9 | 3.8 | 4.2 | 4.3 |
| 7300 | None / None | 3.6 | 3.5 | 3.4 | 3.8 | 3.9 |
| 11992 | None / None | 3.9 | 3.8 | 3.7 | 4.2 | 4.3 |
| 7342 | None / None | 3.6 | 3.5 | 3.4 | 3.8 | 3.9 |
| 8036 | None / None | 3.9 | 3.8 | 3.7 | 4.1 | 4.2 |

**Why the overlap occurs.** [The longitudinal pass](../../app/analyzer/src/labeller.py) uses three future samples on each centered W7 estimate. A difference starts at the left endpoint of a pair of estimates. At 0.1 s spacing a rise at 3.9 s can therefore affect the interval starting at 3.5 s. The independent stop detector uses unsmoothed speeds. In [7342’s CSV](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/raw/trajectory.csv), speeds at 3.5–3.8 s are zero, then 1.455 m/s at 3.9 s. The [context](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/processed/context_medoid.md) presents 3.50 s as the beginning of acceleration. The saved note repeats that interpretation. Shorter windows also change which intervals survive duration and speed-change filtering. Simply disabling smoothing would discard this event in all six cases under the existing rules.

**What the writer can see.** I inspected the block beginning “CuttingIn begins acceleration” through the next frame reference in all six primary context files. None states CuttingIn’s scalar speed there. Five show a lateral component. The older 7300 block lists Ego speed. The current [formatter](../../app/analyzer/src/conflict_frame_selector.py), lines 1657–1675, includes the primary counterpart’s scalar speed only below 15 m center distance or at collision. In 7342 the separation is 23.2 m at 3.50 s. This omission affects the text available for checking a claim about the moving vehicle. Other inputs such as BEV images may supply additional information.

**Two more wording hazards.**

- All six `action.yaml` files give CuttingIn `relation_to_ego: YIELD_TO_EGO`, including the two safe and four collision cases. After earlier exclusions, `_classify_npc_relation` checks whether the minimum gap is below 18 m and the minimum NPC speed below 0.3 m/s. The minima can occur at different times. Initial waiting can satisfy the speed test. This tag cannot establish a response to Ego. The token appears in all six diagnostic descriptions and none of the six primary trial contexts. This check does not attribute any model response to that token.
- [The diagnostic writer](../../app/analyzer/src/description.py) requests offsets around the first qualifying interaction, labels the central row “near-miss” even for collision, and [the sampler](../../app/analyzer/src/kinematics_context.py) reports the requested time with the nearest row's values. Four “after” rows exceeded the recording by more than 0.005 s. [7342](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/processed/description.txt) shows 10.90, 11.20 and 11.70 s after its 10.697 s end. [8036](../../results/batch8/3_cluster_s=0.8032/cluster2/trial8036/processed/description.txt) shows 10.80 s after 10.42 s. Across 114 primary context stamps, zero exceeded that tolerance. Preserve the distinction between the normal input and a legacy fallback.

**Reproduction.** From the repository root, use the analyzer environment (Python 3.9.20, NumPy 1.26.4, pandas 2.2.3). Read `results/batch8/3_cluster_s=0.8032/cluster*/trial*/processed`. Match the agent by name and track ID in `action.yaml`. Sort its sibling `../raw/trajectory.csv` rows by time. For each W in 1, 3, 5, 7, 9 run an in-memory copy of `_longitudinal_actions(time, velocity, road_id, lane_id, 1, "npc")`, varying only the local `win = 7` literal. Compare the first returned acceleration start with the first sampled speed strictly over each threshold and the saved intervals. Count `- At t=` entries in `context_medoid.md` or `context_trial<ID>.md` and “after” table rows in `description.txt` against the last Ego sample, allowing half a displayed hundredth. The six stamp counts in table order were 22, 20, 23, 21, 12 and 16. Source SHA-256 for `labeller.py` was `e5e02babb886563a0439a3be700eb0b769b63bdc7047fe6c5bc720c2c02b2e25`.

This is a within-recording sensitivity test on one scripted vehicle in six related trials. It cannot select an optimal filter, establish population error rates, or validate driver intent. See the [method review and proposed comparison](../research/Trajectory_Descriptions.md).
