# Thesis implementation plan and review decisions

17 December 2026 · **Proposed for discussion. No implementation stage has been authorized.**  
[Index](./README.md) · [Research rationale](./Research_Roadmap.md) · [Measured progress](./Current_Progress.md) · [Deferred work](./future_work/Future_Work.md)

## The proposal for the advisor

**Research question.** When reviewing a simulated driving encounter, does linking each short vehicle statement to the relevant participants, time and measurements help reviewers distinguish supported, contradicted and insufficiently evidenced claims?

**One contribution and two applications.** A is evidence-grounded visual analytics. B tests whether the evidence supports a premise used in liability analysis. C tests whether a claimed avoidance result is justified under its traffic assumptions and time horizon. Both use the same decision task and scoring method. A new driving policy, an automated legal verdict and a new clustering algorithm each require separate studies.

**Why this order matters.** A wrong recording contaminates every later result. A smoothed motion label can survive a correct recording match and still describe the wrong instant. A fluent explanation can faithfully repeat that error. Even a correct explanation can fail when a reviewer opens the medoid instead of the actual boundary trial. Each failure needs a different test. [Munzner, IEEE TVCG 2009, Fig. 1 and §2](https://www.cs.ubc.ca/labs/imager/tr/2009/NestedModel/NestedModel.pdf) explains how upstream errors propagate through visualization design. It motivates the sequence. The local tests below determine whether each change is necessary.

**Scenario decision.** Consider different encounters **before** fixing the event format. Reuse existing recordings first. Define optional road, signal and controller evidence now. Defer new simulation until an agreed claim requires facts that the existing records lack. The [three-batch audit](./evidence/Batch_Selection.md) changes the interpretation of Batch 9 and identifies a source problem in Batch 7. Keep every reported result scoped to the evidence actually recovered.

| Stage | Required deliverable | Depends on | Advisor decision before proceeding |
|---|---|---|---|
| 0 | [Claim, scenario matrix, feasibility and study constraints](./evidence/Batch_Selection.md) | Existing audits | Is the main claim within one family, or does it require transfer? |
| 1 | [Verified trial sources and compatible readers](./evidence/Compatibility_Audit.md) | 0 | Can an event be recovered without losing or changing its identity? |
| 2 | [Independent reference labels, split and evidence contract](./Research_Roadmap.md) | 1 and reviewed task examples | What counts as important, observable and unknown? |
| 3 | [Evaluated action timing and event selection](./evidence/Batch8_Audit.md) | 2 | Which detector and timing convention survive the pilot? |
| 4 | [Consistent Description, Context and BEV inputs](./research/Trajectory_Descriptions.md) | 2–3 | Can each proposed statement be checked from its actual input? |
| 5 | [Deterministic notes, optional constrained model and application checks](./research/Application_Cases.md) | 4 | Is model wording worth its cost and error risk? |
| 6 | [Replayer and Dashboard comparison with a usability pilot](./research/Dashboard_Analysis.md) | 1–5 | Does the interface support the task without revealing the answer? |
| 7 | [Locked evaluation, limitations and thesis](./Research_Roadmap.md) | 6 and study approval | Which claims do the results support? |

The deliverable links open the supporting reports. The numbered sections below give the implementation steps and exit tests. The table gives a review order. A stage can finish by retaining an existing component after a fair test. At every review record the input version, evidence, failed cases, decision and next authorized work in [Current progress](./Current_Progress.md). Pause at the boundary for discussion. Never silently regenerate previous results to make them fit a new format.

## Stage 0. Decide the scope before changing data or prompts

**Problem.** Three batch numbers do not guarantee three usable experiments. A recorded interaction, a locally named XML file and an executed controller can have different identities. The [batch audit](./evidence/Batch_Selection.md) and [scenario feasibility review, §§1–4](./research/Scenario_Feasibility.md) distinguish these sources.

| Candidate | Role to reserve now | What determines inclusion |
|---|---|---|
| Batch 8, left cut-in with parked vehicle | Develop with the six known records. Reserve unseen groups for within-family testing. | Identity and evidence checks for each claim. Keep safe, contact and unresolved cases. |
| Batch 9, parked vehicle and opposing traffic | Preferred second family for transfer of measured interactions. Reserve unseen groups before tuning. | Verify motion and dimensions. Withhold script-dependent claims while the template conflicts with the actor set. |
| Batch 7, exit and crossing traffic | Third-family challenge or explicit missing-source control | Recover matched motion and source first. Separate ITRI and ITRILatest. No silent substitution of another batch. |
| New signalized approach or road-marking test | Conditional extension | Only if the advisor requires a signal or marking claim, or no existing second family supports a required transfer test. |

**Measured feasibility.** The current replay check accepts 3,000 Batch 8 and 2,008 Batch 9 records. All 75 Batch 7 ITRI cases with both candidate files fail the actor check. Across their full motion archives, the median heading difference at closest sampled approach is 18.38° in Batch 8 and 177.91° in Batch 9. That contrast motivates a transfer test. Batch 9’s copied cut-in XML cannot establish the cause of the opposing vehicle’s motion. See [audit §§1–2](./evidence/Batch_Selection.md) for the distinct denominators.

**Decision rule.** If the thesis asks whether the display improves evidence review, prioritize verified Batch 8 and an independently screened Batch 9 challenge. If the thesis promises generalization, reserve a genuinely unseen family and test its required fields before freezing the schema. If a family informs tuning, reserve separate trials and call the result within-family validation. If no second family qualifies, explicitly narrow the claim or approve one small new scenario. Never infer a general result from another clustering of the same motion.

**Deliverable.** Agree on the primary claim, minimum encounter families, the defense deadline, reviewer availability, ethics process, data permissions and cost ceiling. Start study approval and thesis background writing here. Authorize Stage 1 only after this scope review.

## Stage 1. Preserve identity and downstream compatibility

**Observed failure.** Trial 7342 has eight notes-only events, while the Python medoid reader yields an empty timeline. At the same contact time, changing the vehicle dimensions can turn a contact into a 0.159 m separation. See [Batch 8 audit, §§3–4](./evidence/Batch8_Audit.md) and [compatibility checks](./evidence/Compatibility_Audit.md).

1. Freeze original files and a read-only manifest. Bind case archive, dashboard batch, Ego build, trial, recording digest, actor mapping, pose origin, clock transform, geometry and map. Record separate eligibility for motion, contact, roadway, control and modeled continuation. Preserve usable motion if the controller is unknown.
2. Add one reader contract for legacy descriptions, mixed and notes-only files. Test the same fixtures in [selected analysis](../app/llm_pipeline/python/llm_pipeline/selected_medoid_analysis.py), [medoid cards](../app/llm_pipeline/python/llm_pipeline/cluster_cards.py), both pair paths, cluster summary, label review, Report and Replayer. Keep a provenance link to original text. Do not manufacture an agent assignment for an ambiguous legacy sentence.
3. Compare generated inputs offline, before any model request. Version new artifacts separately. Keep cluster membership unchanged.

**Exit test.** All six files remain readable. Preserve 7342's eight event identities once each through the relevant inputs, retain both notes when an event involves two agents, and avoid duplicate mixed text for 7021. Wrong actors, clocks and stale references must trigger an explicit missing or incompatible state. The expected gain is recoverability. This says nothing yet about explanation accuracy.

## Stage 2. Specify the evidence and independent reference

**Why now.** A detector cannot be judged until reviewers agree on the target. Lin scored subject–target–interaction matches. Our reviewers must also locate a change and decide whether a proposed interpretation follows. See [Lin comparison and Ramdhan et al., §§1 and 2.2](./research/Trajectory_Descriptions.md), [evidence contract, §3](./Research_Roadmap.md) and [two applications](./research/Application_Cases.md).

**Design.** Two reviewers independently inspect synchronized motion and source evidence without model output, cluster names or suggested percentages. Annotate an interval, subject, counterpart if relevant, change, source, and whether a claim is supported, contradicted or unresolved. Include routine intervals where no card is warranted. Preserve disagreements and adjudication reasons. Use the six known examples for training, then a proposed 12 new pilot records. Keep duplicates, nearby parameter cases, pair members, alternative clusterings and generated children in one partition. Reserve unseen groups before choosing thresholds. Batch 9 has already been inspected for feasibility. Exclude the manually inspected examples and their groups from testing. Describe any remaining test as held-out trials from a known family. If the method is tuned on that family, drop the claim of transfer to a family unseen during development.

| Evidence to represent | Required when applicable | Missing-data test |
|---|---|---|
| Event and measurement | Trial and track IDs, time origin, interval, sampled time, units, frame, measured value and source reference | Two timestamps round to one visible marker |
| Relationship | Relative order, gap definition, trend, lane or conflict relationship, uncertainty | Center gap substituted for footprint clearance |
| Road and rule | Map version, lane and station, relevant boundary, direction, marking or stop line, applicable rule version | Adjacent double yellow line substituted for the crossed boundary |
| Signal | Movement, controlling head, phase and effective interval, source clock, receipt evidence if available | Neighboring green head, stale phase or unobserved receipt |
| Control and intervention | Configured trigger, logged firing, planner reason if available, modeled actors and validity interval | A configured condition is presented as an executed decision |

**Exit test.** A reviewer can record a vehicle-only, parked-obstacle, opposing-traffic, missing-signal and missing-controller case without forcing a causal sentence. Use labeled synthetic fixtures for unavailable fields. Distinguish absent, unknown and inapplicable. Resolve ambiguous categories before model spending. A fixture tests representation only.

## Stage 3. Evaluate Action Extraction

**Observed failure.** All six CuttingIn acceleration candidates start at zero observed speed. Removing smoothing loses all six acceleration segments. [Timing experiment, §7](./evidence/Batch8_Audit.md) and [Roßberg et al., IEEE IV 2026, Table I](./research/Trajectory_Descriptions.md) motivate comparing rules with different persistence assumptions. Their two-second highway matching window is too broad for our timing question.

**Compare on development data.** Keep the current [labeller](../app/analyzer/src/labeller.py) as baseline. First retain the smoothed interval but derive departure evidence from raw samples, recording the last stationary and first moving samples. Only test adaptive persistence if reviewed misses remain. Evaluate longitudinal changes, lateral movement, changing order and contact separately. A heading change alone cannot establish a lane crossing. Retain detailed raw candidates while merging repetitive display events.

**Exit test.** For 7342 preserve the 3.50 s annotation, zero speed through 3.80 s and movement at 3.90 s. The command time remains unknown. Report matched-event precision, recall, timing errors and missed events by class, using the tolerances in [roadmap §5](./Research_Roadmap.md). Compare false alarms on routine intervals. Prefer the simplest method meeting the pilot's predeclared recall and timing requirements. Do not optimize a universal delay correction from six related starts.

## Stage 4. Rebuild Description and Context from the same facts

**Observed failure.** Four diagnostic checkpoints exceed the recording end. The primary contexts avoid these rows, yet none of the six CuttingIn start blocks reports its scalar speed. A fixed 15 m gate can hide the subject's evidence. All six action files also contain the heuristic label `YIELD_TO_EGO`. These findings and their separate code paths are documented in [the trajectory review, §§1–3](./research/Trajectory_Descriptions.md). K-Risk illustrates layered records and text. Its simulation outcomes do not validate our captions.

| Product | Proposed change | Verification |
|---|---|---|
| [Description](../app/analyzer/src/description.py) | Diagnostic tables retain requested and sampled times, interval definitions and source labels. Remove out-of-range pseudo-observations and distinguish contact from near miss. | No observed row outside recording coverage. A diagnostic fallback cannot silently introduce an inferred motive. |
| [Context and BEV](../app/analyzer/src/conflict_frame_selector.py) | Include the subject's speed on every speed-change candidate. Add only relevant pair, map, control or phase facts. Preserve exact event times separately from image times. | Compare 7342 at departure and contact, 7021 as Parking becomes relevant, and a verified Batch 9 encounter. Test missing and wrong counterparts. |
| [Prompt assembly](../app/llm_pipeline/python/llm_pipeline/split_analysis.py) | Compare medoid and selected-trial inputs, including runtime additions. Record source and frame hashes. Keep retrospective outcome separate from evidence available by decision time. | Test normal and legacy input paths. For a decision-time claim truncate future measurements, filter input and images. Editing only the diagnostic table cannot pass. |

**Exit test.** Trace every eligible claim to its original sample or explicitly missing premise. For a signal fixture, changing an unrelated head must have no effect. Removing the controlling phase must withhold any phase-specific conclusion. The expected gain is verifiability before model generation.

## Stage 5. Write and challenge the claims

**Problem.** The [current prompt](../app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt) requires Ego at each event and encourages a causal explanation from controller status. Evidence may establish co-occurrence only. [NARRATE and Chang et al., §§2.4–2.5](./research/Trajectory_Descriptions.md) motivate action-plus-context and sensitivity tests. Their results cannot identify a simulated planner's intent.

**Required comparison.** Preserve existing notes as historical examples. Produce a deterministic card from the verified event. Let a relevant NPC have its own sentence without forcing an Ego explanation. Use a relation when directly measured. Reserve a controller reason for a matched decision trace. If approved, compare constrained model wording on identical selected facts, with an explicit abstention option. Test reordered agent blocks, swapped IDs with reversible mapping and hidden future evidence. Compare models only after isolating input and prompt effects. Historical files generated under different conditions cannot establish a model advantage.

**B and C use the same facts.** For B, compare a supported contact fact with an unsupported duty or rule premise. Include a correctly quoted but irrelevant source. For C, distinguish recorded motion from a modeled extension, test the horizon and a dependency on Ego. Withhold a fixed-traffic claim when the changed maneuver could alter a trigger. Use [application checks](./research/Application_Cases.md) and [legal and causal literature, §§2–3](./research/Evidence_and_Liability.md). Require specialist review for any legal-correctness endpoint.

**Exit test.** Score unsupported claims, participant swaps, omissions, abstention and review cost together. Missing mandatory evidence must never lead to a definitive attribution in the challenge fixtures. Prefer templates if model wording adds no measurable value. Repeat Stage 1's reader checks on the proposed output. Freeze the wording used in both display conditions.

## Stage 6. Test one review path in the existing Dashboard

**Problem.** A safe medoid can obscure 18 collision KPI cases among 904 members of C0. A comparison can quietly use 7342's 8.20 s timestamp for member 8004's 8.30 s event. The [Dashboard audit and design, §§2–6](./research/Dashboard_Analysis.md) explains the examples, code entry points and supporting work by Gleicher et al., Stokes et al. and Buçinca et al. Their studies motivate explicit comparison and wrong-claim tests. They establish no effect size for this interface.

**Smallest prototype.** In the existing Report, show the population, coverage and exceptions. Open C0 → 7021 → return with the selection intact. Compare 12827 and 8004 on the same clock using their own measurements. Preserve one full-size Replayer, independent agent cards, a shared velocity scale, keyboard access and inspectable evidence. Avoid an additional shared text box, permanent highlighting or a second playback window. Keep generated alternatives outside cluster counts. Opening a result must never launch analysis.

**Separate the experiments.** First test navigation with wording held fixed. Then compare two displays with the same facts, wording, camera, timing and navigation. In the baseline, a reviewer locates evidence manually in the existing view. In the intervention, the card selects the corresponding vehicle, time and measurement directly. Neither condition displays the adjudicated answer. Include plausible seeded errors in both conditions and identify them separately in the analysis. Test one-second actor recognition separately from full evidence review.

**Exit test.** Show all three answer classes in each application, a safe case and an unavailable source. Check map size, card occlusion, adjacent markers, time synchronization and correct return path. Pilot with a proposed 6–8 users after the required study approvals. Use errors and variability to revise the task and estimate study size. A usability pilot alone cannot support an effectiveness claim.

## Stage 7. Freeze the evaluation and finish the thesis

**Before opening the test set.** Freeze the manifest, code and prompt versions, exclusion rules, claim set, independent answer key, display conditions, participant allocation, analysis plan and minimum useful difference. Decide the final sample using the pilot. [Roadmap §5](./Research_Roadmap.md) proposes 60 unseen recordings for descriptive coverage. They are distinct from the participant count. Twelve annotation pilot records plus 60 reviewed records at ten minutes each for two reviewers imply about 24 reviewer-hours before adjudication. If resources are limited, reduce the number of claims and narrow the scope before partitioning.

**Two separate hypotheses.** H1 predicts higher three-class accuracy with direct evidence links at fixed wording. H2 predicts fewer unsupported statements from verified templates or constrained wording at comparable important-event recall. H1 is primary. Test H2 offline using Stage 5 outputs. If only H2 succeeds, the evidence supports better content and leaves the visual benefit unresolved. A gain confined to Batch 8 limits the scope of any transfer claim.

**Primary endpoint.** For each participant and display, compute the proportion correct within each of the three reference classes, then average the three proportions equally. Balance classes within each condition. Compare paired participant scores, counterbalance order and allocate distinct matched encounters so a participant never sees the same case twice. Account for repeated participants and trial groups in confidence intervals. Report confident acceptance of false claims, correct-response time, evidence lookup failures and withheld cases. Report B and C separately as diagnostics. Show Batch 8 and any transfer cohort separately. Do not pool differences in speed range, actor type and map into a claim about the effect of one variable.

**Completion criteria.** Deliver a reproducible provenance and exclusion table, annotated examples with disagreements, a method and ablation table, a working comparison, a controlled evaluation with uncertainty, adverse examples and a limitations chapter. If performance is unchanged or reviewers become more confidently wrong, report that result and retain the simpler view. If recruitment cannot support the planned study, agree on a smaller feasibility thesis with the advisor before changing the claim. No positive outcome or graduation decision is assumed.

## Conditional branch. When does a new scenario belong before Stage 3?

| Scope decision | Earliest required work | Latest safe decision |
|---|---|---|
| Evidence review using recorded maneuvers | Stage 0 identifies needed subjects and relationships. Stage 2 tests missing signal and marking fields with fixtures. | Keep new simulation out of the main study. |
| Transfer to an opposing or crossing encounter | Stage 1 verifies existing Batch 9 or 7 recordings. Use separate development examples only if needed. | Before Stage 2 partitions and freezes the reference definition, reserve a qualifying family or reduce the transfer claim. |
| Evidence about signals or lane prohibitions is a required result | During Stages 1–2, test one instrumented approach or a verified crossing on an existing map. Validate the clock, movement, lane, active marking, stop line and phase source. | Demonstrate the relevant evidence before finalizing affected labels and prompts. In its absence withhold the claim and return to Stage 0. |
| New large batch, new map or Payload publication | After a local sample passes identity, recording, replay and annotation checks. | Separate research approval and publication authorization. Outside the default thesis. |

A signal head in the map establishes an asset. An effective phase additionally needs a time-indexed source linked to the movement. A claim that Ego received it needs a receipt trace. [ASAM OpenSCENARIO XML §10.10](https://publications.pages.asam.net/standards/ASAM_OpenSCENARIO/ASAM_OpenSCENARIO_XML/v1.3.0/10_scenario_creation/10_10_traffic_signal.html) illustrates phase and signal assignments. [Scenario feasibility §§3–5](./research/Scenario_Feasibility.md) documents local runtime limits and the yellow-light calculation. Use fixed green and red controls, a controlled yellow onset and a deliberately missing or wrong state. Analyze stopping feasibility and conflict clearance separately. An edited phase on an unchanged track can test the reader only. A claim about changed behavior requires a matched rerun. For double yellow lines, verify the actual crossed boundary, applicable segment and exceptions before interpreting a violation.

## Workload, cut line and change control

The following are planning allowances for one developer with the current assets. They exclude waiting for approvals, paid calls, new simulations, recruitment and formal data collection. Re-estimate at the end of Stages 1 and 6. Count back from the actual submission date once confirmed.

| Work | Initial allowance | Thesis material produced in parallel |
|---|---|---|
| 0–1. Scope and identity | 1–2 working weeks | Problem, prior work, dataset and exclusions |
| 2. Reference and contract | 1 week plus independent review | Annotation guide, schema and failure taxonomy |
| 3–4. Detection and input checks | 2–3 weeks | Timing sensitivity, ablations and source examples |
| 5. Claims and application cases | 1 week for templates and fixtures | Comparison criteria and annotated cases |
| 6. Display and pilot preparation | 1–2 weeks plus participant scheduling | Interface figures, pilot protocol and revisions |
| 7. Formal study and submission | Estimate after pilot and advisor review | Results, limitations, reproducibility package and defense slides |

**Protect first.** Source integrity, backward compatibility, independently reviewed labels, a deterministic baseline, a single evidence-linked display comparison, both narrow application cases and time for evaluation and writing.

**Cut first.** Broad model comparisons, general Q&A, a new planner, automated allocation, new clustering features, deployment and a large signal batch. Next reduce optional scenarios and interface polish. Preserve negative controls, independent review and the distinction between development and evaluation. [Future work](./future_work/Future_Work.md) specifies when to reopen each extension.

**Revisit the earliest affected decision.** A missing recording returns to Stage 1. A new kind of claim returns to Stage 2. A changed detector requires rebuilding dependent contexts and rechecking outputs. A wording change requires a new comparison version. A visual-only change repeats the display pilot. Once test cases have informed a revision, mark them as development material and reserve fresh groups for any confirmatory claim.

**Next meeting.** Present the Batch 7/9 source conflicts, the 7342 timing example and the 7021 counterpart switch. Agree on whether transfer is required, whether the evaluation can recruit two annotators and study participants, and the submission deadline. The immediate approval request is limited to Stage 1. Future stages remain proposals.
