# Liability attribution redesign

## Stage 1 · Evidence and design · 2026-11-25

The selected trial opens an assessment dialog from Replayer. The report starts with the event, the strongest supported engineering finding, and the evidence behind it. Response assumptions and detailed evidence get separate views. Existing saves and trial data are the inputs.

Use deterministic checks for facts and calculations. Use the model for evidence-linked review questions. This preserves repeatability across trial sizes and prevents the model from filling in missing telemetry. The pipeline reuses indexed actions, `context_medoid.md`, replay poses, and the existing source-bound geometry and counterfactual checks.

| Question | Required evidence and output |
| --- | --- |
| Who moved toward whom? | Synchronized poses, a fixed lateral axis and sufficient coverage. Show each measured movement in metres. Show its share of total measured lateral closure only when both measured components are nonnegative and the sum is positive. A stationary or uninvolved third actor stays outside this pair’s denominator. |
| Could a change prevent the contact? | Match run, actors, motion, dimensions and pose origin. Require a reproduced baseline. Change one actor’s response or path at a time with disclosed settings. Show the sampled outcome through the archived event horizon. |
| Should an actor have braked or yielded? | Separate measured behavior, hypothetical capability and applicable driving rules. Lane relationships, visibility, signals and exact rule conditions determine whether a rule is applicable. Missing inputs produce unresolved questions. |
| Can AI explain why? | Supply bounded facts with evidence IDs and hypothetical results clearly marked. Validate output IDs and render linked review questions. Verify output on a contact and a near miss. Reject unsupported claims and percentages. |

The requested 60/40 example specifies a presentation format. Trial 7342 does not provide evidence for a legal fault split. A quantitative bar can display the measured lateral closure, with its definition and window visible. Apply comparative braking results only to evaluated settings. The two types of results answer different questions.

References consulted:

- [Waymo’s reconstructed crash study](https://waymo.com/intl/fil/research/waymo-simulated-driving-behavior-in-reconstructed/) uses one participant substitution at a time. We reuse that comparison pattern with our simplified motion model and explicit horizon.
- [NTSB Tempe investigation](https://www.ntsb.gov/investigations/pages/HWY18MH010.aspx) separates detection from identifying an imminent threat and the available response. Keep those events distinct in the analysis.
- [Taiwan Road Traffic Safety Rules](https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=K0040013) provides conditional review criteria, including same-lane following distance and parallel clearance in Article 94. Trial 7342 has no verified lane-priority model for an automated legal conclusion.
- [VSCC Attachment 100 publication](https://www.vscc.org.tw/Home/Content/3505), §5.2.1.2 in the downloaded edition, supplies a brake-command reference. It does not establish this AV’s achieved braking or a universal 10 m stopping rule.
- [CHI explanation errors study](https://doi.org/10.1145/3706598.3713088) supports prioritizing accurate explanations. [UK Government chart guidance](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/) supports directly labelled bars and accessible numeric values.

Verification cases: Batch 8 C2 (7342), C0 (8026), and a trial without indexed geometry. Add synthetic lateral, rear-end and crossing cases for rule coverage. A separate case-study run needs a verified selected run and its scope recorded. Record real and simulated provider checks separately.

Usage ledger for this task: no external AI provider request, no API key used, and US$0 model spend through Stage 1.

## Stage 2 · Dialog and reporting · 2026-11-25

- Liability attribution now opens a large Replayer dialog only when clicked. It pauses playback, supports closing and event jumps, and does not add a save.
- Overview shows the archived interaction, measured contributor, directly labelled lateral-closure bars, a short path perturbation result and a source-linked **Why this finding?** timeline. Ego’s acceleration at 5.40 s and deceleration at 8.20 s both appear when inspecting C2.
- **Response tests** shows perception, delay and braking controls and the per-actor results. The source hash and individual parameter runs are collapsed together. **Evidence** holds archived context, actor details, missing inputs, and optional AI review questions.
- Chromium verified dialog opening and closing and the results for C2 and C0 using the archived fixture and the actual local Analyzer. C2 displays CuttingIn at 95.5% and Ego at 4.5% of measured lateral closure. Parking has no percentage because this is a two-vehicle measure. C0 shows the 9.70 s near miss and no contact chart.

## Stage 3 · Cross-case verification · 2026-11-25

| Analysis input | Local result |
| --- | --- |
| Case Study 3, Batch 8, Trial 7342 | Archived contact, verified baseline and one sampled overlap pair. |
| Case Study 3, Batch 8, Trials 8026 and 13060 | No indexed contact. C0 has a near miss and cut-in conflict. Trial 13060 keeps replay-derived observations separate. |
| Case Study 2, Batch 9, Trials 9072 and 10144 | Exported pass. No sampled overlap or indexed contact. |
| Case Study 2, Batch 9, Trials 10709 and 10230 | Exported fail and one overlap pair under assumed replay geometry. The run lacks indexed annotations for these medoids, so the report does not promote these samples to archived contacts or assign a contributor share to a verified collision. |

The Case Study 2 check used Batch 9’s archived analysis and motion. It was a local assessment check, with no change to Batch 7 qualification or cross-scenario ODD.

The Analyzer verification passed 16 tests, including lateral closure, distinct crossing and rear-approach labels, and withholding attribution for crossing geometry. Dashboard type checking and both evidence tests passed. The evidence tests reject invented model citations and verify the replay geometry checks. The laptop checklist uses port 13000 and opens the report explicitly from Replayer.

## Stage 4 · Timeline verification

**Why this finding?** now places pre-contact motion and the final three archived clearance samples in time order. Chromium verified Trial 7342, the 95.5% and 4.5% bars, Ego acceleration at 5.40 s, and the 0.40 m, 0.10 m and 0.00 m clearances at 10.20 s, 10.50 s and 10.70 s. All three clearances link to the selected trial’s medoid context. The response settings and dialog close control were also checked. This stage made zero external model calls.

Model spend through this stage: **0 API keys used, 0 external model requests, US$0**. The mocked adapter received the real local report facts and selected C2’s contact at 10.70 s and Ego’s acceleration at 5.40 s, then C0’s near miss at 9.70 s and Ego’s deceleration at 9.20 s. The payload excluded the API key. A live output review needs explicit authorization for the chosen provider and the evidence bundle. Results from that review have not been collected.

## Stage 5 · Cited AI explanation

The new **Explain with gpt-6-luna** action sends compact event, motion, clearance and evaluated response rows. The local Analyzer still determines the event, closure share and modeled outcome. The model generates observed, interpretation and conditional sentences with evidence IDs. The Dashboard validates IDs and section types, displays the exact quantities through the local sources, and separates measured motion from the assumed response. Model text is advisory. The verifier checks evidence references, categories, and common unsupported claims. It cannot establish that every prose inference follows from its sources.

- The default is `gpt-6-luna` at $0.10 input and $0.50 output per million tokens. `gemini-3.1-flash-lite` is the manually selected fallback at standard paid rates of $0.25 input and $1.50 output. Each click makes one request with a 500-token output limit. The model receives neither replay tracks nor source URLs. [OpenAI model and pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) · [Google pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite)
- Initial live validation exposed a JSON-mode input error and a timing overstatement in C0. The archived motion annotations provide start times. C0’s CuttingIn acceleration onset was 3.90 s and does not establish overlap with Ego deceleration at 9.20 s. The revised input includes only the event’s actors and nearby motion. The prompt explicitly treats motion times as onsets.

| Final live Dashboard run | Inspected output | Luna tokens in / out | Estimated USD |
| --- | --- | ---: | ---: |
| C2, Trial 7342 | Cites archived contact and zero clearance. Names CuttingIn’s larger lateral movement and Ego’s deceleration. Describes the absence of sampled contact under modeled Ego braking as conditional. | 874 / 107 | $0.0001409 |
| C0, Trial 8026 | Cites the near miss, Ego’s deceleration, and the lateral approach. Leaves the modeled-response section empty because there is no evaluated braking counterfactual. | 546 / 90 | $0.0000996 |

Both final checks ran through Chromium, the Dashboard endpoint, and the real Luna API. Dashboard type checking and all three evidence tests passed. The final two runs cost an estimated **$0.0002405**. Four responses with captured usage total **$0.0004820** at standard rates. One earlier successful browser response is excluded from that total because its test failed before logging usage. Two HTTP 400 replies returned no usage. The tests used one OpenAI key. Gemini was not called because Luna passed.

## Stage 6 · Contribution chart and existing trial context

- Replaced the sideways-motion chart and its duplicate narrative with **Collision contribution estimate** and **Why?**. Each actor’s share is their successful braking tests divided by all successes across both participants. The Analyzer requires a reproduced baseline, the same complete test grid for both participants, and at least one success. An uninvolved actor has no score.
- The fixed grid assumes perfect perception and compares 0.5 s and 1.0 s delays at 5.0 and 8.2 m/s², changing one vehicle at a time. C2 yields 4 successes for CuttingIn and 2 for Ego. The 66.7% / 33.3% split depends on this intervention and grid. It measures the modeled effectiveness of changing each driver’s braking. A vehicle can prevent a crash even when it did not create the conflict. This rule cannot assign legal responsibility, infer perception, or establish historical braking capability. [Waymo counterfactual reconstruction method](https://waymo.com/intl/fil/research/waymo-simulated-driving-behavior-in-reconstructed/) · [VSCC benchmark index](https://www.vscc.org.tw/Home/Content/3505)
- Reused the dataset builder’s existing `context_medoid.md`. **Why?** links the action-time evidence, and Luna receives the compact action facts and matched response-test results. In C2, the context records Ego starting to accelerate at 5.40 s at 6.5 m/s while CuttingIn was 16.4 m ahead and the bodies were 12.1 m apart. The reference supplies no universal speed-and-gap obligation.

Chromium verified the two bars and their **Why?** sources for Trial 7342, and no bars for the 8026 near miss. Luna cited the acceleration and deceleration sequence and both matched test counts for 7342. For 8026, it reported a near miss and left the braking comparison empty. The local endpoint also checked seven archived trials across Batches 8 and 9. Only 7342 qualified for percentages. All 17 Analyzer tests, four Dashboard evidence tests, and Dashboard type checking passed.

Stage 6 used one OpenAI key and two Luna requests. Trial 7342 used 1,108 input and 150 output tokens ($0.0001858 estimated). Trial 8026 used 551 input and 92 output tokens ($0.0001011 estimated). The estimated stage total is **$0.0002869**, with zero Gemini requests.

## Stage 7 · Design and archive audit

The Overview will answer three separate questions. **Why?** will start with the observed sequence and source links. **Share of successful braking tests** will show the fixed-grid counts and their proportions. Legal fault remains undetermined. The chosen method preserves measured time, speed and gap, while keeping the one-actor braking change and its assumptions separate. A model explains cited events and does not assign the bar weights. The NTSB Tempe report is an example of why detection, classification, path prediction and brake-system response require distinct evidence. [NTSB investigation](https://www.ntsb.gov/investigations/pages/HWY18MH010.aspx) · [Waymo one-actor counterfactual study](https://waymo.com/intl/fil/research/waymo-simulated-driving-behavior-in-reconstructed/)

Checked the local VSCC Attachment 100 Word document against the official 1150626 publication listing. §5.2.1.2 specifies a minimum brake command of 5.0 m/s² after imminent-collision detection, with tests under §§6.4–6.5. §5.2.1.4 describes controlled vehicle-to-vehicle test conditions, including a flat dry road with grip and small centerline offset. The cut-in is not that test. The model uses 5.0 m/s² as assumed achieved deceleration, and the source does not establish a stopping obligation for the archived speed and gap. [VSCC publication](https://www.vscc.org.tw/Home/Content/3505)

Batch 9, Case Study 2, has collision-marked medoids 10709 and 10230 with both existing action artifacts and indexed original simulator CSVs. Index the medoid actions with the existing backfill and check pose alignment, contact time and complete matched braking tests before showing a share. An export failure or approximate overlap alone will still be insufficient.

## Stage 8 · Dashboard and archive implementation

- Updated Replayer's `TrialAssessment.tsx` to show **Share of successful braking tests** with the individual counts beside the bars. **Why?** starts with the cited actions and links to the assumptions. A reproduced collision without a complete test grid gets an explicit unavailable state. The existing dialog and separate tabs remain the entry points.
- Ran `conda run -n analyzer python scripts/build_phase_b_annotations.py --batch-id 9`. It published four local annotation files from archived actions and refreshed the existing manifest. The local API verified a separate converging-path collision (10230, contact at 18.94 s, both vehicles 4 of 4) and contact with a parked vehicle (10709, 14.08 s, no evaluable braking grid).
- Initial Luna review of 10709 phrased the relative approach ambiguously because the stopped annotation started outside the event's evidence window. The indexed evidence reader, Analyzer and UI now preserve action end times, accept intervals reaching the pre-contact window, and display those intervals with source links. The prompt checks overlap before describing simultaneous actions. The verifier rejects explicit simultaneity without two overlapping motion citations. Added an evidence test covering this regression.
- The first browser attempt selected both study-3 medoids when switching from C2 to C0. The rerun follows the existing toggle selection behavior by clearing C2 before selecting C0. It checks the new dialog before making the next provider call.

## Stage 9 · Live output review and citation fixes

- Luna initially discussed the editable response when the chart used the fixed comparison. The endpoint now supplies the matched grid as the conditional evidence whenever a chart exists. The validator requires both grid citations from the same collision. The user can still inspect editable responses in **Response tests**.
- A later C2 interpretation added a plausible sideways-motion comparison while citing only the acceleration, deceleration and clearance rows. The prompt now requires a source for each clause. The validator rejects a sideways comparison without the corresponding comparative-motion evidence. The automated tests exercise both failures.
- Browser verification uses the archived-demo route and a three-trial replay fixture for reliable canvas loading. The page, assessment endpoint, archive citations and OpenAI API are live. The test selects C2, verifies the chart and evidence link, closes the dialog, changes to C0 in the same tab, then verifies that the old explanation is gone before requesting the C0 answer. Batch 9 is checked against the normal local Dashboard endpoint using its full archived motion.

## Stage 10 · Final acceptance

Local commands passed:

- `PYTHONPATH=app/analyzer/src conda run -n analyzer python -m pytest -q app/analyzer/src/tests/test_trial_assessment.py app/analyzer/src/tests/test_collision_comparison.py` · 17 tests.
- `cd app/dashboard && bun test src/app/api/trial-assessment/evidence.test.ts && bun x tsc --noEmit` · six evidence tests and a clean type check.
- `git diff --check` passed.

Chromium exercised one Batch 8 session from C2 through C0, including the 1200 × 820 dialog at the test viewport, chart and counts, source-link HTTP 200 and trial ID, visible 5.40 s jump button, closing and reopening, and absence of stale AI text after changing trial. This used fixture-sized replay data from the existing archive, with the live local analysis endpoint. The cross-study checks used normal local API calls against archived Batch 9 motion and validated archive links. No saved analysis was added.

| Final live case | Result and checked Luna excerpt | Evidence |
| --- | --- | --- |
| Batch 8 / 7342 | Contact at 10.70 s. CuttingIn 66.7% (4/4), Ego 33.3% (2/4). “Ego began accelerating while CuttingIn was ahead, then began decelerating as CuttingIn drew closer.” | e8 at 5.40 s, e10 at 8.20 s, e15 at contact. Both matched-grid IDs support the conditional ranking. |
| Batch 8 / 8026 | Near miss at 9.70 s. No chart. “Ego was decelerating as the lateral approach was annotated.” | e7 spans 9.20–10.80 s. e4 and e2 are the approach and conflict. Earlier acceleration ending at 6.90 s was removed from the final model context. |
| Batch 9 / 10230 | Converging-path contact at 18.94 s. Ego 50% and Opposite 50% (4/4 each). “Ego accelerated before the recorded contact.” | e7 spans 16.50–17.50 s, e4 describes convergence, e1 identifies contact. Both grid IDs support the conditional result. |
| Batch 9 / 10709 | Contact with Parking at 14.08 s. No chart. “Ego slowed while Parking remained stopped through the contact.” | e5 and e6 cover contact, e11 gives zero clearance. Neither grid had a synchronized response sample, so no probability or percentage was assigned. |

Batch 8 Trial 13060 and Batch 9 Trials 9072 and 10144 had no indexed contact and no chart. The final validator also accepted the inspected live responses using the current context rules. The UI continues to withhold legal fault. The chart supports a statement about braking sensitivity in this fixed grid. It cannot rank who created the conflict.

Live requests for this goal only. All used one configured OpenAI key and `gpt-6-luna`. No Gemini calls. Costs use standard input/output estimates and exclude prior goals.

| Trial | Attempt within trial | Input | Output | Estimated USD |
| --- | ---: | ---: | ---: | ---: |
| 7342 | 1 | 1108 | 123 | 0.0001723 |
| 7342 | 2 | 1146 | 112 | 0.0001706 |
| 7342 | 3 | 1105 | 135 | 0.0001780 |
| 7342 | 4 | 1142 | 125 | 0.0001767 |
| 8026 | 1 | 626 | 90 | 0.0001076 |
| 8026 | 2 | 663 | 71 | 0.0001018 |
| 8026 | 3 | 625 | 83 | 0.0001040 |
| 10230 | 1 | 693 | 111 | 0.0001248 |
| 10230 | 2 | 731 | 111 | 0.0001286 |
| 10230 | 3 | 647 | 119 | 0.0001242 |
| 10230 | 4 | 684 | 112 | 0.0001244 |
| 10709 | 1 | 751 | 74 | 0.0001121 |
| 10709 | 2 | 855 | 75 | 0.0001230 |
| 10709 | 3 | 892 | 72 | 0.0001252 |

**Total:** 14 live calls, one distinct API key, estimated **US$0.0018733**. Local verification and deterministic tests had no provider cost. [OpenAI Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna)

## Cited share · Offline integration checkpoint · 2026-11-27

The compact Replayer panel replaces the earlier dialog. The three sections are **Liability split**, **Why this result?**, and **Sources**. Select linked time markers to seek in place. Source cards highlight the reviewed lane-change clauses and the matching insurance-table passage inline, with separate links to the official articles and exact PDF viewer pages. **Engineering evidence** retains the earlier Explain action. New reports omit the braking-test percentage grid.

Assessment reports are written atomically under the selected archive and clustering scope. Saved share proposals are checked again against the current analysis hash, reviewed facts and catalog when reopened. A failed write leaves the assessment unmarked. No saves or archived inputs were changed during the isolated checks.

| Archive | Verified outcome from route calls |
| --- | --- |
| Batch 8 · 7752 | Contact at 12.12 s, prior review markers at 8.10 and 11.00 s, NLIA III.I.4 PDF page 7 and Safety Rules Art. 98(1)(6) available as candidates. No share assigned. |
| Batch 8 · 7708, 7342 | 7708 remains contact unavailable and has a separate file. 7342 reproduces contact at 10.697 s. No share assigned. |
| Batch 7 · 2952, 2951 | Selected replay loaded. Exact source geometry remains unverified for both. No share assigned. |
| Batch 9 · 10230, 10709, 9072 | Contacts at 18.940 and 14.077 s. 9072 has no verified contact. No share assigned for all three. |

The eight checks invoked the actual Dashboard handlers and Analyzer in an isolated copy with no Next.js server. They used zero API keys, zero provider calls and US$0. Chromium on the existing port 3000 server then verified 3→6→3, Trial 7752's no-share state, highlighted candidate passages, the evidence link and keyboard seeks at 8.10, 11.00 and 12.12 s. Initially those links remained static while the bulk motion ZIP loaded. The exact selected-motion fallback fixed that, and the same browser test passed on repeat. Positive shares have stub validation coverage. The broader browser passes are tracked below.

### Controlled live Share

One Gemini 3.1 Flash-Lite request used the isolated synthetic lane-entry fixture. The accepted row was **NLIA III.I.4, sole-cause branch**. The server returned **Synthetic A 100%, Synthetic B 0%** and an unsafe lane entry at **3.30 s**, linked to Safety Rules Art. 98(1)(6). The saved result revalidated and loaded without a second provider request. Chromium rendered the same sanitized response in an intercepted test tab and verified the bar, explicit 0% label, reason and statute link. One configured key was used. The first launch ended before contacting Gemini and used no tokens. The successful request used **1,053 input tokens, 641 output tokens, and US$0.00122475 estimated**.

### Final browser matrix

| Payload save | Selected trials and result in both passes |
| --- | --- |
| Batch 7 · `lab_casestudy1_twoAVs-1.zip` | 2952, 2951 · valid saved analysis, contact unavailable for both |
| Batch 8 · `lab_casestudy3-3.zip` | 7752 at 12.120 s and 7342 at 10.697 s · verified contact. 7708 · separate report, contact unavailable |
| Batch 9 · `lab_casestudy2-3.zip` | 10230 at 18.940 s with candidate III.II.4. 10709 at 14.077 s with candidate III.I.5. 9072 · contact unavailable |

The archive cases displayed **No share assigned**. Exact selections used the existing Dashboard selection actions so dense non-medoid points could be identified by trial ID. The separate 7752 browser check clicked the medoid button and exercised the reading order, source links, and timeline. The Batch 7 cache returned HTTP 200, but its initial load exceeded the first test timeout. The longer repeat succeeded, with the focused replay bound separately to the pinned archive.

The final 7752 repeat forced a source-open failure. The panel retained the highlighted passages and displayed the copyable address. **Engineering evidence** exposed the assumed braking check, and the three keyboard seeks and 3→6→3 switch still passed.

### Trial 7752 follow-up

The panel now uses just **Liability split**, **Why this result?**, and **Sources**. Chromium verified both the three- and six-cluster selections from `lab_casestudy3-3.zip`. Each showed contact at 12.12 s, the same candidate rule, and **No share assigned**. Each kept its own YAML. The offline run verified the archived timeline excerpt and nearby facts, and the stub verified the added model request context. No paid model call was made for this follow-up.
