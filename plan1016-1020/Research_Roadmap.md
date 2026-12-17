# Research roadmap for evidence-grounded visual analytics

17 December 2026 · **Research direction approved. Implementation pending.**

[Implementation stages](./Implementation_Plan.md) · [Current progress](Current_Progress.md) · [Dashboard analysis and design](research/Dashboard_Analysis.md) · [Application cases](research/Application_Cases.md) · [Future work](future_work/Future_Work.md)

[Original investigation checklist](archive/Investigation_Register.md) · [Measured Batch 8 findings and screenshots](evidence/Batch8_Audit.md) · [Papers and Taiwanese sources](research/Evidence_and_Liability.md) · [OpenSCENARIO, yellow lights and Payload](research/Scenario_Feasibility.md)

**Most consequential local finding.** With the same recorded positions at 7342’s 10.697 s contact, one available set of vehicle dimensions gives 0.159 m separation and the matched source dimensions give overlap or touch. The same test on 7021 gives 0.264 m versus contact. The saved contacts agree with the matched source. Verify dimensions, clocks and map location before comparing explanations or models. See the [two-trial geometry check](evidence/Batch8_Audit.md#31-would-the-choice-of-vehicle-dimensions-change-contact).

## 1. Agreed scope

**A. Main contribution.** Test whether linked visual evidence helps people distinguish supported, contradicted and unresolved claims at the trial, pair and cluster levels. The proposed primary endpoint is reviewer-level mean balanced accuracy across the three decisions. Correct-answer time and confident acceptance of wrong claims are secondary. Keep the underlying facts and task difficulty comparable.

**B. Liability and C. Avoidability.** Use these as two applications of the same review method. In B, evaluate whether the evidence supports a proposed rule. In C, evaluate whether a modeled outcome holds under its stated traffic assumptions. The study does not require a complete legal classifier or a new planner.

**First engineering priority after approval.** Preserve every event through the single-trial reader and downstream products. A correct card in the Replayer can still yield an empty timeline in a cluster summary. See the [compatibility experiment](evidence/Compatibility_Audit.md).

**Proposed research question.** When reviewing simulated vehicle encounters, can analysts distinguish a supported explanation from an unsupported one more accurately and quickly if each vehicle’s short description links to the exact event, counterpart and evidence, and the system explicitly withholds unsupported conclusions?

Use Batch 8 as the development setting. Include safe maneuvers, side contact, rear contact, an intervening parked vehicle and cases with inadequate evidence. Screen Batch 9 as a distinct recorded encounter family and hold Batch 7 for source recovery. See the [cross-batch checks](./evidence/Batch_Selection.md). Test missing rule evidence in fixtures first. A real signal or marking experiment requires an explicit transfer question. A production legal service, full simulator redesign and general chat assistant would each require separate validation.

**Why this is a plausible thesis.** The local [Chiu et al. manuscript](../_IEEE_ITS_2026__Behavior_Centric_Visual_Analytics_for_Scenario_Based_Safety_Evaluation_of_Autonomous_Vehicles.txt) already links scenario parameters, trajectory projection, clusters, representative trials, boundary regions and replay. Its abstract and evaluation discuss three case studies and expert feedback. Treat it as prior project work. The filename does not establish publication status. Chiou already predicted appraisal outcomes, CADD already links two vehicles’ actions to statutes, AITP already combines video and legal retrieval, and Hou already links replay and evaluation. None of those features alone supports a novelty claim here.

**Candidate contribution.** Use the project’s near-boundary pairs to expose where a physically similar encounter changes the evidence for a rule, or where evidence is inadequate for either choice. Evaluate whether a time-linked display reduces unsupported conclusions, including when plausible model prose is wrong. A reproducible annotated set, an evidence representation tested against simpler alternatives and a controlled user study would support a defensible master’s thesis. Novelty and publication remain open until the closest work, results and advisor expectations are reconciled.

**Avoid a circular result.** Never use the prompt’s own branch rule as the reference answer. A procedure that prints 50/50 whenever both lateral speeds converge can agree perfectly with its own rule and still be unvalidated. The independent variable is the evidence and presentation supplied to a reviewer. The response is whether the reviewer correctly accepts, rejects or withholds a claim.

## 2. Approaches compared before implementation

| Approach | What it tests | Burden and main failure | Decision |
|---|---|---|---|
| Method 1. Current combined prompt on Luna | Existing end-to-end behavior | Low engineering. Allocation instructions can shape event summaries. Missing evidence can look like confidence | Freeze as a baseline on untouched trials |
| Method 2. Substitute a stronger model only | Whether the model is the bottleneck with identical inputs | More API cost. It can follow an unsound instruction better | Small paired diagnostic after permission |
| Method 3. Deterministic motion and rule templates | Whether a model is needed for action, time, participant and simple rule checks | Modest engineering. Brittle on unusual combinations and uncertainties | Mandatory competing baseline. Prefer this if it performs equally well |
| Method 4. Verified event facts plus a constrained language explanation | Whether controlled evidence improves grounding or brevity | Requires source alignment and explicit unknown states. Selection can suppress key events | Primary candidate for the user study |
| Method 5. Retrieval over versioned rules plus a reviewed predicate checklist | Whether the right source and branch are recoverable | Requires legal annotation. Retrieval can miss exceptions or select attractive wrong branches | Narrow secondary task with two-party pilot rules |
| Method 6. Supervised fault classifier or tuned LLM | Whether prior adjudicated examples predict new findings | High data and expert cost. Domain shift, case duplication and label leakage | Defer until enough independent labels exist |
| Method 7. Matched simulation interventions | Whether a proposed change affects contact under explicit traffic assumptions | Requires compatible controller and reproducible reruns. Interactions can invalidate replay | Secondary validation on a few cases. Avoid using it as an oracle of fault |

Compare the methods on the same eligible cases and report unsupported ones. Budget time for annotation and failed source joins before optimizing token count. If the deterministic baseline wins, keep the simpler method. If constrained explanations only improve prose, limit claims to usability. If the rule reviewers cannot agree, evaluate evidence adequacy and retrieval without claiming liability accuracy.

## 3. Single-trial evidence contract proposed for review

**Check the time before writing the sentence.** In the [six-case timing experiment](./evidence/Batch8_Audit.md), section 7, the first CuttingIn acceleration label preceded observed movement by 0.4–0.5 s. Removing smoothing lost that segment in all six trials. Keep the existing detector as a candidate generator. Distinguish its interval from the raw observation, the BEV sample and any verified command. Compare a deterministic card with model wording on identical facts before changing models. See [Lin’s thesis, the current input paths and recent research](./research/Trajectory_Descriptions.md).

### 3.1 One event timeline with independent cards

Keep one chronological list and one optional statement per relevant moving vehicle. Give the underlying event an ID, a time origin, one or more linked participants, an event type, and references to immutable observations. The vehicle being described, the vehicle under evaluation and the source controlling motion are separate concepts. A scripted vehicle may be the subject of an observed action. It has no independently inferred intention. A stationary vehicle can be crucial without needing a sentence. A signal or marking can be the only relevant counterpart.

The following is an illustrative design, **not generated trial output**. The compact fields are sufficient for presentation. The adjacent evidence would be generated by code and joined by ID. A future implementation should select real identifiers from a manifest, never let the model invent them.

```yaml
schema_version: 2
trial_id: "7342"
time_origin: payload_observation_clip
decision_timeline:
  - id: e082
    timestamp: 8.2
    event_type: speed_change
    participants: [Ego, CuttingIn]
    evidence_refs: [ego_decel_082, pair_082]
    agent_notes:
      - agent: Ego
        action: Begins slowing
        context: CuttingIn is ahead-left and the gap is closing.
        claim_type: observed
evidence:
  ego_decel_082:
    source: annotated_interval
    agent: Ego
    interval_s: [8.2, 9.7]
  pair_082:
    source: processed_pair_sample
    sample_s: 8.2
    agents: [Ego, CuttingIn]
    center_distance_m: 8.1
    footprint_clearance_m: 3.6
    bearing_deg: 40.4
    range_trend: closing
```

The example intentionally omits a separate `description`, `actor`, highlight configuration and a second CuttingIn sentence. The complete measurement store may remain outside the card YAML. In that case bind references by trial and source hash. Keep the existing `agent_notes[].note` as an accepted input. A deterministic presentation adapter can join action and context into one string for older consumers. Test whether retaining only `note` plus event evidence performs equally well before adding separate prose fields.

**Important events.** Propose candidates from measurements before writing text. Keep the raw events even when compact cards omit them.

| Include a compact event when… | Omit or merge when… | Failure check |
|---|---|---|
| A new actor changes path overlap, longitudinal order or required interaction | An actor remains stationary or distant with unchanged relevance | 7021 Parking becomes relevant and later yields focus to CuttingIn |
| An acceleration, slowdown or stop materially changes the approach or available response | Speed fluctuates or the same explanation repeats across an interval | 7342 early acceleration should not produce four copies of the same relation |
| A lane transition, direction change, stop-line passage or controlling phase alters the applicable question | A noisy lane ID flips at a road join or an unrelated signal changes | Check active geometry and movement linkage |
| A local minimum, near-contact, contact or separating outcome changes the interpretation | Several samples merely refine one approach | Keep all critical samples accessible. Verify exact contact even when markers overlap |
| A material observation is absent or contradictory | There is no basis for inventing an action for Ego | Record the missing predicate. Suppress unsupported prose |

Calibrate thresholds for change and merging using the development set. Record the sampling period, smoothing, minimum persistence and uncertainty. Compare a raw annotation baseline with relation-change selection. Evaluate event precision and recall against reviewed intervals. Take the final time from the full-resolution measurement, independent of rounded marker text. Avoid a minimum event quota.

### 3.2 Evidence rules that apply to every vehicle

| Available source | Allowed wording | What remains uncertain |
|---|---|---|
| Pose, velocity or annotated interval | Describe measured motion or the annotation with its time. Use “while” for a simultaneous relation | The decision rule and perception |
| Matched template | “The scenario specifies a rightward offset when the configured gap falls below the threshold.” Put full semantics in the detail view | Whether and when this instance fired |
| Matched filled file plus execution log | Name the executed action, triggering entities and firing time | Subjective intent |
| External controller assignment | Identify controller provenance. Describe observations independently | Which perceived object prompted an action |
| Time-matched planner decision with reason and object IDs | Attribute a reason explicitly to the logged controller. Use “because” only for a directly supported relationship | Whether that controller’s inference was correct or legally justified |
| Missing, incompatible or stale source | Show only supported facts and an explicit uncertainty on inspection | All dependent conclusions |

Represent `control_source`, `motion_state` and `evidence_source` independently and time-locally. For instance a vehicle can be stationary under a storyboard before it begins moving. Track lateral and longitudinal authority separately where supported. For the prompt, supply a short eligible-event table and the available facts. Require the generator to select valid IDs and omit routine actions. Validate every ID, participant, timestamp and quantitative claim. Reject or mark an invalid claim instead of silently dropping it and calling the trial complete.

### 3.3 What the legal reader needs that the card should never have to carry

| Group | Required evidence for a supported finding |
|---|---|
| Identity and clocks | Batch, trial, run, original or modeled branch, actor alias, build and model, map and scenario hashes, sample and clip origin, timestamp tolerance |
| Motion and geometry | Reference point, dimensions, heading, speed source, acceleration window, lane and valid station, lateral motion in a common road frame, order, gap trend, body separation and contact method |
| Road and control | Movement, approach, lane count, permitted directions, markings and active interval, speed limit source, signs, applicable signal, stop line, phase age, entry and exit times, temporary overrides |
| Conflict and opportunity | Relevant vehicle or pedestrian, first observable cue versus actual detection, reaction bounds, available distance, queue or blocked exit, competing constraints and unknowns |
| Interpretation | Distinguish motion, behavior category, control rationale, first contact, causal hypothesis and legal duty. Include evidence for and against every candidate |
| Legal basis | Jurisdiction and as-of date, duty or exception, actor-specific premise values true/false/unknown, rule and version, PDF page/branch when applicable, role mapping, abstention reason, reviewer disposition |

Generate descriptive observations without the insurance table, cluster label, invented outcome or future window. Give the legal reader the measured record, candidate premises, explicit contrary evidence and references. Allow a full-replay retrospective account in a separate pass. These stages can share deterministic code and need not incur two LLM calls. Use code to retrieve exact percentages only after a supported role and branch decision. Report checked facts, unresolved predicates and conditional illustration separately. A safe trial should show “no contact allocation task” even if it has a rule concern.

### 3.4 How far to classify

For the first study, classify (1) safe versus verified contact versus unresolved recording, (2) rear, side, other or uncertain configuration, (3) interaction phase and participants, (4) whether each relevant duty can be assessed, then (5) supported, contradicted, ambiguous or out-of-library branch. Preserve separate reasons for missing evidence and missing law. Test same-direction interval, lane-change and rear-following cases first. Include red, steady yellow, flash and white/yellow marking examples as applicability tests. Leave multi-party percentage calculation, product liability and personal legal advice outside the claim. Report all uncovered categories. A broad 107-branch label task has too few verified examples here.

## 4. Is Luna causing the errors?

There is no controlled evidence yet. [llm_factory.py](../app/llm_pipeline/python/llm_pipeline/llm_factory.py) and the [model picker](../app/dashboard/src/app/_shared/utils/analysisModels.ts) default to `gpt-6-luna`. [TrialAssessment.tsx](../app/dashboard/src/app/batch/%5Bid%5D/_components/TrialAssessment.tsx) has a narrower supported-model check. The saved 7342 token block is not an immutable model identifier. Log returned model ID, settings, prompt and image hashes, pipeline commit and request date for future experiments.

OpenAI’s [Luna model documentation](https://developers.openai.com/api/docs/models/gpt-6-luna) describes a high-volume model, and [Astra](https://developers.openai.com/api/docs/models/gpt-6-astra) is a possible complex-reasoning comparator. Both accept images. Neither page establishes Taiwan appraisal accuracy. The [evaluation guide](https://developers.openai.com/api/docs/guides/evaluation-best-practices) recommends task-specific criteria and classifications or comparisons. No paid call was made here.

**Cost illustration.** The saved 7342 file reports 88,024 input and 5,198 completion tokens. With standard uncached prices checked during this review, USD 0.10/0.50 per million input/output tokens for Luna and USD 10/50 for Astra, this gives about USD 0.0114 versus USD 1.14 per identical token count. Twelve matched cases at those sizes cost about USD 0.14 versus USD 13.68 per condition. Actual image accounting, generated tokens, reasoning, retries, caching, price changes and account access can differ. Check prices and support again before authorizing a run. An already wired second provider is an alternative if access is approved. Never combine model and evidence changes into one comparison.

### Optional model comparison after input and template checks

1. Freeze the six reviewed cases for development and regression only. Assemble 12 additional diagnostic cases grouped by recording and parameter neighborhood with safe, rear, side and incomplete cases. Blind annotators to generated outputs, filenames indicating outcome, cluster name and model. Allow the correct answer “undetermined”.
2. On Luna change **one factor at a time**. Remove compulsory causal wording, then add verified event facts, then remove legal hints from description generation, then compare all-row retrieval to scoped retrieval. Include deterministic templates and an independently reviewed facts condition to bound extraction errors.
3. After the deterministic and fixed-model comparisons, consider the existing combined prompt on Luna and the same request on one approved comparator. Keep frames, evidence order, output limits, permitted tools and common reasoning settings fixed where supported. Randomize order. Save raw and parsed outputs separately. Re-run the strongest evidence condition with the comparator to detect interaction.
4. Use controlled negative cases. Mask a phase, swap the relevant and adjacent lane’s marking, relabel CuttingIn to a neutral ID, remove a trigger, vary an irrelevant background vehicle, and trim future frames. Expect the affected claim alone to change or become unknown. Mark edited evidence as synthetic. Do not represent it as new driving behavior.
5. Score event detection, claim support, action/agent pairing, retrieval, branch selection and abstention separately. Track retries, invalid YAML, discarded notes, latency and spend. Repeat a subset three times to measure instability. Only expand to a second model on held-out cases if the diagnostic suggests useful gains.

**Interpretation.** A failure with the correct evidence missing is an input problem. Correct raw text lost during normalization is a software problem. Repeated false causes across models under compulsory wording implicate the instruction. Improvement with the same packet under another model supports a model effect. If switching models materially reduces harmful confident errors on untouched cases at acceptable cost, consider selective escalation. If expert disagreement is large, narrow the target. Never use agreement between two LLMs as ground truth.

## 5. Experimental protocol and failure criteria

### Reference set

* Freeze a manifest with reasons for exclusion. Group records by raw recording digest, same scenario seed, alternative clusterings, counterfactual parent and nearby parameter neighborhoods. Keep each group in one partition. A second clustering of one trial is the same observation.
* Pilot 12 new cases for annotation usability. If feasible reserve **60 additional untouched cases** as a descriptive evaluation, aiming for 15 each of verified side, rear, safe and indeterminate/negative controls. Screen feasibility without consulting generated labels. Record natural prevalence separately. Keep intentionally corrupted twins grouped with their originals and report synthetic stress tests separately. If a stratum is unavailable, report its size and reduce the claim.
* Two reviewers first label actions, interacting agents, intervals and evidence independently. A person competent in Taiwanese appraisal should independently review contested duty and allocation predicates. Resolve disagreements by documenting reasons and the remaining uncertainty. If no specialist is available, limit conclusions to factual support, citation matching and user comprehension. Twelve pilot plus sixty evaluation cases at ten minutes per reviewer per case would require about 24 reviewer-hours before adjudication.
* Evaluate rule candidates using expert-labelled applicability with provision text and alternatives. For court comparisons de-identify records, group appeals, withhold the court’s result and quoted opinions from the input, and label the actual issue decided. Keep judicial validation distinct from simulated trials.

| Task | Task metric | Required diagnostic |
|---|---|---|
| Event extraction | One-to-one precision, recall and F1 by event type, actor and time | Match to interval or within one sample where appropriate, repeat at 0.25 and 0.5 s. Contact must resolve to the verified sample. Report errors on short episodes |
| Explanation | Unsupported factual or causal claims per all checkable claims, plus trial-level incidence | Review coverage of important events to detect a method that stays silent. Score attribution of motives separately |
| Law retrieval | Recall@3 for reviewed applicable branches with a no-relevant-branch option | Compare full catalog, keyword retrieval and structured filters. Show which exceptions were lost |
| Adjudication aid | Macro-F1 for evidence adequacy, selective error versus coverage, false definitive allocations on unknowable cases | Also report party-role swaps, incorrect source/page, contradictions and failure to abstain. Score percentage arithmetic separately |
| Human interpretation | Reviewer-level balanced accuracy for supported, contradicted and insufficient-evidence decisions. Track actor, counterpart and change recognition separately | Response time on correct answers, unnecessary seeks, confidence when wrong and ability to find the supporting measurement |
| Operational cost | Cost per accepted, supported case, median and p95 time | Record dropped and retried requests, setup and review labor |

Use raw agreement plus Cohen’s kappa for two categorical raters, and show the confusion matrix and class prevalence. For paired comparisons bootstrap **trial groups**, preserve matching, and use paired tests for binary outcomes when suitable. For user tests account for repeated observations by participant and trial. Pre-register one primary endpoint and report confidence intervals. Sixty independent cases with zero errors still permit a one-sided 95% upper error bound near 4.9% (1 − 0.05^(1/60)). In a 15-case subgroup it is about 18%. Correlation reduces precision further. These are planning numbers, not a claim of sufficient power. Determine final sample size from pilot variability, the smallest useful difference and available independent cases.

### Display study

For the primary comparison hold text, available facts, screen size, velocity scale, camera, timeline and navigation constant. Compare manual evidence lookup against direct event-to-evidence links. Evaluate wording separately in Stage 5. Counterbalance order and equivalent clips. Do not show the same scenario to a participant twice in a memorization-sensitive comparison.

Use a 6–8 person usability pilot before deciding on a powered study. Briefly show a frame or short clip, hide it, and ask who changed motion, which other road user mattered and whether the observation proves a reason. Test one-second exposure for recognizing the participants separately from longer reading and evidence inspection. Include a false yet plausible causal explanation to measure unjustified acceptance. Check lab ethics and consent requirements before recruiting. Do not claim improved understanding solely from preference ratings.

**Falsification.** If the compact display does not improve the primary task or causes more confident errors, keep the simpler view. If removing legal hints makes no difference, report that null result. If results depend on a single named template, claim within-scenario performance only. A wrong source binding, overwritten real trial, wrong timestamp or definitive share on a deliberately missing mandatory predicate blocks deployment regardless of average score.

## 6. What changes downstream?

| Workstream | Reuse and proposed change | Regression or evidence gate |
|---|---|---|
| 1. Single trial | Reuse motion annotations, context and BEV. One read adapter for description-only, mixed and notes-only inputs. Preserve raw artifacts and separate measured facts from authored claims | Six saved files readable. C2 includes eight events in every current downstream input. No repeated caption or forced participant |
| 2. Scenarios | Verify each batch and map separately. If signal transfer is required, test one isolated approach using the [feasibility protocol](research/Scenario_Feasibility.md) | Capture the right lamp, stop line, road marking and receipt time. A missing or stale phase must remain unknown |
| 3. Liability | Compare premise checks to the current [combined prompt](../app/llm_pipeline/prompt_templates/combined_liability_section.txt). Return competing rows and missing premises before percentages | Independent review, conditional results labelled by source, explicit abstention and separate tests for no contact |
| 4. Avoidability | [Generator](../app/analyzer/src/generate_avoidability.py) already checks a source and scenario, intervention timing and 0.20 m model clearance. [Maneuver programs](../app/analyzer/src/maneuver_program.py) already support up to six phases. [Geometry](../app/analyzer/src/avoidability_geometry.py) samples 25 footprint points and bounds interpolated separation | Preserve the existing refusal if a trigger could change. Include rule, map, dynamics, continuation and horizon checks. Rerun interactive agents for dependent changes. Label frozen traffic, modeled extension and closed-loop rerun separately. A feasible path cannot establish a duty or decision motive |
| 5. Clusters and pairs | Keep the existing numerical partitions for the first comparison. Show reviewed/eligible/total, outcome mix and withheld counts in existing cluster summaries. Link a pair to the first verified difference. Keep cluster border color for membership | No new LLM prose, contact labels, allocation or avoidance outcomes in discovery features. If adding signal-relative time or lane relationship later, compare identical trial sets, stability across seeds, adjusted Rand index, silhouette and expert interpretability. Avoid mixing maps without alignment |
| 6. Q&A | Reuse [the chat prompt](../app/llm_pipeline/prompt_templates/odd_chat_system_prompt.txt) and [existing action safeguards](../docs/evaluation/policy-case-trace.md). Retrieve by trial, event and evidence ID | Test “Why did it turn?”, “Which line was crossed?”, “Did the driver see yellow?” and “Does 50/50 follow?” Score correct evidence, abstention and seek time. Preserve confirmation for actions. Never silently substitute a medoid for a selected trial |
| 7. Thesis | Package data provenance, negative controls, blinded reference judgments, display task and limitations | Separate project inheritance from new contributions. Publish only what licenses and review permit. Report unresolved cases |

For avoidability, a sampled drivable polygon cannot guarantee the absence of every small obstacle or prove a maneuver is lawful. Include buildings, curbs and prohibited crossings where reliable polygons exist. Compare full-footprint containment with the current sampled test on thin obstacles and curved roads. Keep all alternative paths outside the original clustering population. A failed bounded search should remain “no validated candidate found”.

### How Dashboard analysis fits the thesis

Keep one Replayer and use the existing Analysis panel to inspect the scope and origin of each claim. The reading path moves from a population to a counterexample or an actual pair. The generation path still runs from medoid evidence to pair contrast, cluster summary and cross-cluster review. Report assembles the saved results. These two paths serve different tasks.

| Question | Proposed design | Check |
|---|---|---|
| Does a cluster description hold for every member? | Show the collision numerator, denominator, provenance and a link to exceptions beside the label | C0 has 18 failures among 904 members. 7021 must open as itself. |
| Which recording supports the proposed difference? | Compare the two real pair members on one clock. Label any medoid reference separately | C0–C2 uses 12827 and 8004. Never substitute 8026 or 7342. |
| Can a reader reject an unsupported explanation? | Link one short claim to measured evidence, then let the reader inspect alternative interpretations | Test identical evidence with and without the link. Separate retrieval time from accuracy. |

The [panel audit and design rationale](research/Dashboard_Analysis.md) compares five alternatives, explains the measured Batch 8 examples, reviews empirical and design sources, and defines a staged test. Preserve the player size and keep the evidence available on demand.

## 7. Implementation sequence and decisions

The [implementation plan](./Implementation_Plan.md) is the single schedule for this review. It supersedes the earlier M0–M5 estimates. Agree on the scenario claim, then verify source identity and reader compatibility before changing the detector, context or prompt. Use [the batch audit](./evidence/Batch_Selection.md) to distinguish a replay match from a verified scenario, and [the future work register](./future_work/Future_Work.md) to decide what to cut. Approval of the research direction does not authorize software changes.

## 8. Decision log and author input

**Completed during this review.** Wrote the investigation plan first. Inspected the current files, reproduced the C2 timeline loss, audited the insurance index, joined the archive and motion inventory, checked scenario identities, projected a lane boundary, tested the latest Replayer and reviewed papers, official model pages, laws, technical examples and UI references. Saved the observed screenshots beside these reports.

**Obstacles found.** The cache is incompatible with the reviewed actor set. Raw station and lane offsets are constant. Annotation and first observed motion differ. The relevant lane boundary and recorded lane ID need reconciliation. A vehicle card is occluded and two markers overlap. The simulator build and signal transport require runtime confirmation. Some papers were accessible only through previews. No model benchmark, specialist-adjudicated reference set or fresh simulation was available to validate the hypotheses.

**Decision recorded on 17 December.** The author chose A as primary, with B and C as applications, and agreed to include downstream compatibility in the first milestone. The old A–F phase sequence has been retired. [Historical decisions and tests](archive/Phase_A-F_History.md) remain available.

**Before dependent work.** Obtain separate implementation approval, agree on annotation authority, available participants, ethics review and deadlines, then finalize the protocol. Set data recipients and spending limits before any paid model comparison. New simulation infrastructure and specialist allocation scoring are conditional extensions. Document a missing prerequisite and pause its dependent task.
