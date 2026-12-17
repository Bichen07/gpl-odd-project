# From trajectory labels to defensible vehicle descriptions

17 December 2026 · [Roadmap](../Research_Roadmap.md) · [Batch 8 measurements, section 7](../evidence/Batch8_Audit.md) · [Explanation and liability review](Evidence_and_Liability.md)

**Recommendation for the meeting.** Keep Lin's rule-based action extraction and bird's-eye views (BEV) as the baseline. Change the evidence supplied to the writer first. A smoothed segment can identify a useful interval while giving a misleading answer to “when did the vehicle start moving?” The Replayer needs a specific vehicle, an observable change, a relevant relationship and a way to verify each claim. A plausible reason for the motion is a separate research question.

**Most important local result.** In six saved Batch 8 trials the first CuttingIn acceleration label began while its recorded speed was still zero. Removing smoothing lost all six acceleration segments under the existing thresholds. The initial experiment therefore favors keeping the detector for finding candidates and checking the wording against raw observations. It does not establish an optimal detector.

## 1. What we inherited and where the tasks diverge

Wei-Yu Lin, *Interaction-Centric Traffic Scenario Extraction from Real-World Data via MLLM-Based Analysis for Autonomous Vehicle Validation*, master's thesis, Institute of Multimedia Engineering, National Yang Ming Chiao Tung University, January 2026. The supplied copy is `../xosc_gen/312553015_Thesis__Copy_ (1).pdf` relative to the repository root. Page numbers below are printed pages. The local sibling checkout is needed to inspect the original code.

**A direct follow-up exists.** Wei-Yu Lin, Wen-Chieh Lin, Bo-Yun Lai and Chieh-Chih Wang, [Interaction Centric Traffic Scenario Extraction via MLLM-Based Analysis for Autonomous Vehicle Validation](https://ir.lib.nycu.edu.tw/handle/11536/197529/full), IEEE/RSJ IROS 2026, pp. 2412–2419, [DOI 10.1109/IROS61738.2026.11777380](https://doi.org/10.1109/IROS61738.2026.11777380). NYCU verifies the authors and publication. The conference full text was inaccessible. Treat this as the closest related publication from the same group. Whether it changes the experiments or thresholds remains open. All Lin results below come from the supplied thesis. Count the two records as one research line until compared.

| Stage | Thesis and local `xosc_gen` | Current GPL-ODD path | Consequence for this project |
|---|---|---|---|
| Extract | §4.2, pp. 14–16. `main.py` step 1 calls `models/labeller.py`. The longitudinal pass differences velocity, separates signs outside ±0.05 m/s², splits sustained intensity changes at 1.5 m/s² and filters short or small final changes. Route and lane actions also use the map. | [Labeller](../../app/analyzer/src/labeller.py), [thresholds](../../app/analyzer/src/taxonomy.py). The port adds a centered seven-sample mean before differencing, a separate stop detector, and same-lane heading changes. The final segment must exceed both 0.5 s and 0.2 m/s. Earlier split segments have a separate path. | The port can move a boundary. A heading arc alone cannot prove a lane change or a turn command. |
| Describe | §4.2 and `models/description.py`, `_timeline_description` and `generate_description`. Step 2 groups templated initial state, actions and route information by agent. The code filters pedestrians and can express a reconstructed route as intended movement. | [Dataset builder](../../app/analyzer/src/dataset_builder.py), `write_context_md`, and [frame selector](../../app/analyzer/src/conflict_frame_selector.py), `format_conflict_timeline_sentences`. The principal text groups measurements by timestamp, with separate pair, vehicle and secondary-agent facts. [Description tables](../../app/analyzer/src/description.py) are a separate artifact. | Preserve one clock and render independent agent notes. Keep a relevant parked obstacle available even when it has no action sentence. Revisit agent eligibility before a pedestrian study. |
| Sample | §4.3, pp. 16–17. `main.py` step 2.5 samples action starts and ends with a 0.1 s minimum spacing. `models/scenario_interpretation.py` reads the agent log, map information and snapshots. | `select_action_frames` adds checkpoints around labelled conflicts. A single displayed frame can represent several events. | Preserve each source time and the actual sampled frame time. A post-event frame can clarify an outcome without establishing what was known earlier. |
| Interpret | §§4.4–4.5. Step 3 classifies interactions with optional review. Steps 4–5 can generate and adjust OpenSCENARIO files. The five types cover following distance, overtaking, yielding at merging or crossing paths, and proceeding after conflict resolution. | [Single-trial prompt](../../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) produces notes, interaction resolutions and contact details. The dashboard serves analysts inspecting an existing recording. | A useful reconstruction of the interaction does not identify the original controller's reason. A collision can only support a yield or pass interpretation if the sequence independently supports that interpretation. |

**What Lin measured.** §§5.1–5.2, pp. 28–30, use 38 manually chosen 10–30 s clips at two unsignalized German inD intersections. Matching requires the correct subject, target and interaction type. In §5.6, Table 4, five runs per configuration with Gemini 3 Flash Preview, temperature 1.0 and top-p 0.7 produced overall mean F1 of 0.6567 for the base prompt, 0.7293 with reasoning instructions, 0.6854 with reflection, and 0.7573 with both. §5.7, Figures 6–8, reports mean trajectory displacement errors of 1.0373, 1.2106 and 1.4828 m by increasing difficulty. The same small collection supported configuration comparisons. These scores leave event timing, faithfulness of causal language and reviewer comprehension untested. They provide no estimate of Batch 8 liability accuracy.

**Where a change actually takes effect.** [prepare_single_trial_pack](../../app/llm_pipeline/python/llm_pipeline/split_analysis.py) reads `processed/context_trial<ID>.md` for a selected trial such as 7021. For a medoid such as 7342 the [loader](../../app/llm_pipeline/python/llm_pipeline/cluster_interpretation_pipeline.py) prefers `context_medoid.md`, followed by `context.md`, `description.txt` and compact action YAML. The pack appends [control information](../../app/analyzer/src/scenario_traffic.py) and can include conditional or verified replay evidence. The [selected-trial path](../../app/llm_pipeline/python/llm_pipeline/selected_medoid_analysis.py) also checks that the diagnostic file exists. Editing only `description.txt` would miss both normal inputs. Check the assembled prompt and chosen frame IDs, since a saved context file alone cannot reconstruct every historical request.

## 2. What changed in the literature after January 2026?

This targeted review searched by author and title, then by behavior-change detection, traffic interaction mining, trajectory-to-text annotation, grounded driving explanations and temporal reliability. Inclusion required a concrete analogue of an extraction, representation or evaluation decision. Text-to-scenario generation alone runs in the opposite direction. I inspected methods and results in the linked versions below. The publication status distinguishes proceedings, workshops and preprints. The studies use different tasks and denominators. Their scores cannot rank methods for this dashboard.

### 2.1 Finding changes in motion

Niklas Roßberg, Sinan Hasirlioglu, Mohamed Essayed Bouzouraa, Wolfgang Utschick and Michael Botsch, [Behavior-Centric Extraction of Scenarios from Highway Traffic Data and their Domain-Knowledge-Guided Clustering using CVQ-VAE](https://arxiv.org/pdf/2603.16964), [IEEE Intelligent Vehicles Symposium 2026](https://doi.org/10.1109/IV66570.2026.11623871). See §IV-B and §V-A–B, Table I.

The authors combine acceleration magnitude with persistence, use separate return thresholds and accumulate lateral displacement. On 100 manually annotated highD vehicles with 119 changes, a prediction had to fall in a two-second window and match the composite label. Rule-based precision/recall was 0.741/0.916, against 0.196/0.244 for an exponential-moving-average detector and 0.302/0.723 for CVQ-VAE cluster changes. This supports an inexpensive adaptive-rule challenger. Their highway data are sampled at 25 Hz. Their tolerance would hide the timing discrepancy found here. Their separate 16,768-example clustering experiment cannot establish a benefit for our existing clusters.

### 2.2 Tracking which vehicle matters over time

Stefan Ramdhan, Kyanna Dagenais, Vera Pantelic, Victor Bandur and Mark Lawford, [Scene Graph-based Driving Scenario Extraction for Automotive Egocentric Datasets](https://arxiv.org/pdf/2609.00333), [preprint submitted 31 August 2026](https://arxiv.org/abs/2609.00333). See the temporal-logic extraction method, Tables I–II and limitations before §VI.

The authors query sequences of scene graphs using linear temporal logic. On 850 Argoverse 2 logs, Table I reports cut-in F1 of 0.327 with tracking, 0.813 with tracking and state, and 0.855 with map information added. The reference contains 64 cut-ins, with relevant-track matching and at least 50% overlap under their many-to-one protocol. The reference itself is rules over annotated tracks and maps. This supports testing explicit participant and relation changes. It cannot establish human agreement or a causal explanation. We already have track IDs. Start with time-indexed pair records and test whether a graph adds anything.

### 2.3 Building context from trajectories before writing prose

Heye Huang, Jingguang Li, Zhiyuan Zhou, Paul Liang, Mingyu Wu, Kitae Jang and Jianqiang Wang, [A knowledge-augmented dataset of high-risk driving scenarios with LLM annotations for autonomous driving](https://arxiv.org/pdf/2607.07103), July 2026 preprint, K-Risk. See pp. 5–6, the data records on p. 8, and “Closed-loop usability of the extreme subset”, Table 2.

Twenty sources including inD contribute 31,398 high-risk events. Numerical records, structured descriptions, abnormal-behavior cues and an LLM layer for a subset have distinct roles. Experts reviewed the generated records. In 262 selected extreme scenarios the authors report simulator collision rates of 4.58%, 2.67% and 1.91% over successive feedback trials. This is a sequential decision experiment. There is no controlled estimate here of whether a caption correctly attributes a motive. Reuse the separation of records and text. Exclude later outcomes from a decision-time account and retain routine controls to measure false alarms.

### 2.4 How much can an explanation say?

Ashkan Yousefi Zadeh, Zishuo Zhu, Xiaomeng Li, Andry Rakotonirainy, Sebastien Glaser, Ronald Schroeter, Patricia Delhomme and Zahra Mehraban, [NARRATE: A Multimodal Real-World Australian Driving Dataset for Human-Centred Explanations in Automated Driving](https://arxiv.org/html/2608.14767v1), August 2026 preprint. See §§3, 6.4 and 7, Table 7.

The study collects 2,050 events from 35 drivers and instructors in Brisbane, including immediate statements and video-assisted recollections. Under participant-disjoint evaluation, retrieval by action plus context gave ROUGE-L 0.158 compared with 0.129 for action alone. T5-base conditioned on action, context and kinematics reached 0.238. The direction motivates testing concise action-plus-context cards. Word overlap cannot measure truthful attribution. Even their self-reports can be retrospective. In our simulations a controller assignment alone supplies far less evidence of a reason. Require a matching decision trace before attributing one.

### 2.5 Checking whether wording changes the answer

Chun-Peng Chang, Chen-Yu Wang, Holger Caesar and Alain Pagani, [Probing the Reliability of Driving VLMs: From Inconsistent Responses to Grounded Temporal Reasoning](https://arxiv.org/html/2603.09512v1), [CVPR Workshops 2026](https://www.dfki.de/web/forschung/projekte-publikationen/publikation/17259). See §§3 and 5.2, Table 1.

On FutureVQA's corresponding-image test, GPT-4o scored 76.2% on one presentation and 66.1% when required to answer correctly across reordered choices. No prediction of the future was needed in that condition. The latter criterion is stricter. Its difference is not an estimate of hallucination frequency in free text. Here, permute the order of agents within a timestamp and rename IDs reversibly. Compare the recovered event, participant and claim type after mapping IDs back. Keep chronological order fixed.

### 2.6 Linking a sentence to the correct object

Muhammad Ahmed Ullah Khan, Mohammed Elamine, Sheikh Talha Uddin, Didier Stricker, Sk Aziz Ali and Muhammad Zeshan Afzal, [NeuroSymbEAD: A Large Scale Neuro-Symbolic Caption Dataset for Omni-Directional Embodied Autonomous Driving](https://arxiv.org/pdf/2609.16919), September 2026 preprint. See §3 and §§4.1–4.4, Table 2.

The authors derive relative position and orientation from KITTI-360 geometry and evaluate 3DJCG on five training and two validation sequences with ground-truth boxes. The baseline achieves BLEU-4 of 54.67 and reference accuracy of 96.42%. These are separate language and object-linking tasks with known boxes. A static object link leaves temporal relevance unresolved. Reuse measured object IDs and coordinate frames, then score whether the selected counterpart changes at the right moment.

## 3. Proposed revision for Batch 8

**First change to context generation.** Include the subject's own speed evidence whenever the writer is asked to describe a speed change, even outside the current 15 m proximity gate. In all six saved start-event blocks, CuttingIn’s scalar speed was absent. Lateral speed alone cannot establish a stop. For 7342, give the writer the candidate start (3.50 s), last zero-speed sample (3.80 s) and first moving sample (3.90 s, 1.455 m/s) with distinct labels. Only the last observation supports a departure card here. Retain proximity filtering for background detail. Test this targeted change before adding more text to every frame.

**Keep the chronological evidence, write only the change.** For each candidate, store the trial and track IDs, interval, actual sample time, source clock, measured quantity, unit, reference frame and provenance. Distinguish a retrospective segment boundary, the first observed threshold crossing, a configured condition and a logged firing time. Keep missing values unknown. Preserve both requested and sampled times in diagnostics. Suppress requests outside recording coverage. Use a distinct outcome label for contact.

**Select by evidence.** Promote a departure, stop, material speed change, pass, change of overlap or relevant counterpart, closest conflict or verified contact. Merge repetitions while preserving measurements on inspection. Check sustained changes against noise on the development set. Allow one relevant agent to speak without requiring a sentence from Ego. A stationary object may explain the geometry without getting its own note. Use the [roadmap's source rules](../Research_Roadmap.md), section 3.2, for every actor. Reserve “because” for a specific, time-matched decision with its supporting object or a verified trigger execution. A trigger explains a command, never a driver's mental state.

| Time and source | Proposed card wording | What stays in evidence |
|---|---|---|
| [7342](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/processed/context_medoid.md), 3.50 s | No departure note yet | Smoothed candidate starts. Recorded speed remains zero. |
| 7342, 3.90 s | **CuttingIn** · Starts moving ahead of Ego. | First sampled movement. Exact trigger time unknown. |
| 7342, 8.20 s | **Ego** · Slows as the gap to CuttingIn narrows ahead-left. | Retrospective slowdown interval. Center distance 8.1 m, footprint gap 3.6 m. No brake command established. |
| [7021](../../results/batch8/3_cluster_s=0.8032/cluster0/trial7021/processed/context_trial7021.md), 17.40 s | **Ego** · Slows alongside Parking on the right. | Parking clearance 0.8 m. CuttingIn is 6.5 m behind longitudinally. Which object prompted slowing is unknown. |
| 7021, 19.45 s | **Ego** · Contact with CuttingIn from behind-left. | CuttingIn is 5.1 m behind and 1.5 m left. Contact alone leaves responsibility unresolved. |

These are design examples. Preserve legacy YAML, the existing map size, one timeline and click-through evidence. No shared prose box or highlight-duration field is needed. Downstream readers should consume the same event IDs. Pair comparisons must distinguish the compared trial from its medoid. Cluster summaries must report member support separately. Liability must inspect the original evidence. Avoidability must label its modeled continuation and assumptions.

## 4. What would change the recommendation?

| Competing approach | Smallest useful test | Cost and reason to defer or adopt |
|---|---|---|
| Current segmentation and current notes | Freeze the six existing outputs as regression fixtures. Repeat on the same trials for a controlled generation comparison only after approval. | Lowest setup cost. Preserves current defects as a baseline. |
| Current segments plus raw timing checks and templates | Replay departures, passes and contact from existing records. | Low CPU cost and no model calls. Preferred first comparison. Reject if critical events disappear. |
| Adaptive persistence and hysteresis | Change only the segmenter. Retain the same cards and geometry. | Modest calibration cost. Adopt only with better held-out timing and recall at comparable false positives. |
| Explicit temporal relationships | Add pair state changes to identical motion candidates. Remove one relation at a time. | Low for three tracks. Defer full graph infrastructure unless simple records miss multi-agent sequences. |
| Evidence-constrained model wording | Give the model the same selected facts as templates, constrain references to existing IDs and allow abstention. | Paid inference and review. Keep only if it improves comprehension or coverage without increasing unsupported claims. |
| Model review or a learned segmenter | Compare independent review to one pass, or learned detection to rules, in separate experiments. | Extra calls or training labels. Reopen only when the simpler method fails on a recurring reviewed error class. |

**Evaluation order.** Use the six cases for debugging only. Then apply the [held-out protocol](../Research_Roadmap.md), sections 4–5. Keep duplicate trajectories and closely related parameter neighbors together. Have two reviewers independently mark important intervals, agent IDs and evidence sufficiency from raw replay before seeing generated text. Report disagreement. Keep a distinct category for unobservable motives.

1. Match each detected event once by vehicle, counterpart where relevant, action and reviewed interval. Report precision, recall, onset error and misses by event type. Repeat at one sample, 0.25 s and 0.5 s. Preserve exact verified contact times.
2. Hold the selected events fixed for the wording comparison. Score unsupported facts, unsupported reasons, omissions, participant swaps and stability under reordered agent blocks. For an online claim, rerun with only the prefix available at that time, including the filter and images. Mark any full-trace interpretation as retrospective.
3. Hold facts and screen area fixed for the display study. Ask who changed motion, which counterpart mattered and what the recording cannot establish. Record correctness, time and evidence inspections. Reject a shorter display if it saves time by hiding critical events or increasing false certainty.

The defensible research opportunity is to test whether reviewers can catch timing and attribution errors with traceable agent cards. Existing papers already cover extraction, language generation and object grounding. A novelty claim requires the controlled comparison and a full comparison with Lin's IROS paper.
