# Plan mode brief — redo Phase B as cited liability attribution

You are in Plan mode. Investigate the repository and write one actionable plan. Do not edit product code, prompts that the running app loads, results, or clustering. Do not commit. Do not rerun clustering. Do not start a second Next server. Do not read or print API keys.

Write the report to:

`plan1016-1020/LiabilityAttribution_Plan.md`

That report is the only file you create. If a section needs a diagram, use a mermaid flowchart in the report.

## Goal

Redo Phase B so Liability attribution can judge who is responsible for a collision in one selected trial, using the analysis we already know how to produce, and a cited share. The current Phase B implementation may be kept, changed, or deleted when the report shows why. Later phases may need a small follow-on edit. The report must say which ones.

The product name stays **Liability attribution** (肇責歸屬). It is a simplified attribution from the recorded trial plus a published rule the model retrieved for that scenario. It is not a police finding, an insurance payment decision, or a court judgment. Say that on the screen.

A reason with no retrieved source is invalid. The model may interpret many scenario types, and every reason must point at the passage that supports it. A citation the model remembers, or a URL it was not given in this call, is a hallucination and must be rejected. Rigor here means the same discipline as a judge: find the applicable published text, apply only what that text says, and decline when the recorded facts do not meet it.

The dialog must make that readable in one glance. Search a few public pages for a simple pattern, then design the screen from those patterns. After implementation, test selected trials in batch 7, batch 8, and batch 9, read the output, adjust the rule match or the screen, and test the same trials again.

## Decisions already made

Treat these as inputs. You may recommend a better mechanism. Do not silently drop them.

1. Prompts live in `app/llm_pipeline/prompt_templates/`. The current Explain text is `liability_attribution_prompt.txt`, loaded by `app/llm_pipeline/python/llm_pipeline/trial_assessment_explanation.py`. It runs only after Explain, and only when the trial has an indexed contact. It describes movement. It must not emit a percentage.
2. The share is a second step. Search builds a source catalog that covers many scenario types, not one lane-change row. At runtime the server retrieves the passages that match this trial’s maneuver and puts only those passages in the prompt, each with a stable id and its URL. The model selects one retrieved id, or says none match, and the reason quotes that passage and the analysis timestamp. The server copies **100%**, **70/30**, or **50/50** from the retrieved row. The model does not type the percentage and does not invent a source.
3. Do not take the percentage from VSCC. Attachment 100 is a brake-command test. Do not take it from the police 初判表. That form lists possible causes and states no percentage. The cause class uses appraisal vocabulary: one cause, main cause and secondary cause, or equal causes. The percentage is the May 2014 Non-Life Insurance Association table (中華民國產物保險商業同業公會《汽（機）車肇事責任分攤處理原則》): one cause 100%, main/secondary 70/30, equal causes 50/50, plus 5% for each extra cause that has a causal link. A court may differ under Civil Code article 217. Label the number **insurance-table share**.
4. Same-direction lane change: 100% on the vehicle that changes lanes without a safe gap (Road Traffic Management and Penalty Act article 45(1)(4); Road Traffic Safety Rules article 98). The 70/30 branch needs the other vehicle to have been speeding. The freeway row (Freeway and Expressway Traffic Control Rules article 11) applies only when the road is a freeway. The rear-end row, 100% on the following vehicle, is a different pattern. Do not treat “the car behind should have yielded” as the cut-in rule.
5. Trial 7752 is the worked example. Its timeline already exists at `results/batch8/6_cluster_s=0.5947/cluster3/output/medoid_trial.yaml` and is not drawn on the Replayer clock or in the liability dialog. CuttingIn closed 1.933 m sideways, Ego moved −0.144 m, holding CuttingIn’s lateral path removes the sampled contact, holding Ego’s leaves a contact at 11.5 s. The analysis says CuttingIn’s rear met Ego’s front-left while Ego was at 0.2 m/s. Road class and speed limit are not in the recording, so no share is assigned until those facts are present or marked unavailable.
6. Trial 7708 is the non-medoid. It has motion and no indexed contact, no CSV, and no analysis yaml. Trial 7342 is the 3-cluster C2 medoid. A saved report exists for 7342, 7708, and 7752 under `results/batch8/collision-assessments/`. Opening the dialog recomputes and writes the file. The dialog does not read the file to paint the screen.
7. Keep `output/medoid_trial.yaml` until every reader has moved. Also write `output/medoid_analysis.yaml` for the medoid. For any other trial, write `output/trial_<id>_analysis.yaml`. Investigate whether the existing medoid writer (`medoid_trial_prompt.txt`, BEV, `processed/context_medoid.md`) can run on one selected trial. Recommend reuse, a thinner single-trial path, or both, with the files that would have to change.
8. The 50/50 braking-test bars answer “could a modeled brake have removed the contact.” They are stored and not shown. The report may delete that grid from the liability path if the movement evidence plus the rule row replaces it. Say what code and tests go away.

## What to read before you decide

- `plan1016-1020/PhaseB.md`, especially “Liability attribution at a glance” and “Cited liability share.”
- `plan1016-1020/1016-1020implement_plan.md`, the “Follow-up — cited liability share” section and §1.2 item 2. That item says the model does not calculate a responsibility outcome. This follow-up amends it only for a retrieved row. Trace every later section that still assumes Phase B is a braking-share chart or that `medoid_trial.yaml` is the only trial card.
- `plan1016-1020/PhaseA.md`, `PhaseC.md`, `PhaseD.md`, `PhaseE.md`, `PhaseF.md`, and `CollisionAssessment_Review.md`. List the edits each phase needs. Write “no change” when that is true.
- Medoid path: `app/llm_pipeline/prompt_templates/medoid_trial_prompt.txt`, `app/llm_pipeline/python/llm_pipeline/split_analysis.py`, `app/analyzer/src/cluster_paths.py`, `app/dashboard/src/app/api/_lib/clusterPaths.ts`.
- Liability path: `app/dashboard/src/app/batch/[id]/_components/TrialAssessment.tsx`, `app/dashboard/src/app/api/trial-assessment/route.ts`, `evidence.ts`, `app/analyzer/src/trial_assessment.py`, `app/analyzer/src/collision_comparison.py`, `app/dashboard/src/app/api/collision-assessments/store.ts`.
- Worked files: `results/batch8/6_cluster_s=0.5947/cluster3/output/medoid_trial.yaml`, `results/batch8/collision-assessments/trials/7752.json`, `trials/7708.json`, `trials/7342.json`.

## Search the liability sources

Search the public web before you freeze the rule catalog. Do this in the plan, and design the product so the share step can do a bounded retrieval of the same kind of sources. The starting set is the May 2014 insurance table PDF, the New Taipei Police note on the preliminary analysis (https://www.police.ntpc.gov.tw/cp-3509-1979-1.html), the Taipei appraisal FAQ (main cause, secondary cause, or equal cause, no binding percentage), and Judicial Weekly 2102. Those four are not enough for every scenario.

Search far enough to cover the scenario families a selected trial can actually be: same-direction rear-end, lane change and cut-in, roadside start, door opening, opposite direction, intersection and turning, freeway lane change, and a vehicle that is stopped or parked. For each family, record the published rule, the statute it names, the share it states, and the URL you opened. Prefer the statute, the appraisal rule, and the insurance table over a law-firm summary. If a page disagrees with the table, keep both and say which one the product may cite.

The catalog in the report is the library the model is allowed to use. A scenario with no retrieved row stays `no_match`. Do not fill the gap with a plausible share.

## Dashboard visualization

Search the public web for simple layouts a person can read without a legal background. Look at three kinds of page and name the URL you actually opened:

- an insurance or claims page that shows two parties and a share in one line
- an accident timeline with a few marked times, not a dense log
- a short judgment or appraisal headnote: the result, then the reason, then the source

Design the Liability attribution dialog from those pages. Keep the current Replayer dialog. Do not add a new page. The first screen shows, in this order:

1. Who, and the insurance-table share, or a plain line that no share is assigned.
2. One sentence: the recorded fact, the retrieved rule, and the share class that rule states.
3. The source as a link. The link is the retrieved URL, not a label written by the model.
4. The analysis timeline on the same clock as the Replayer time bar, with a jump to each marked time.

A missing fact is a short line under the share, such as road class unavailable. Do not hide it in a second tab. Do not bring back the braking-test bars as the share. Sketch the layout in the report with a small ASCII or mermaid block, and say which searched page each part follows.

## Report outline

Use these headings.

1. **Decision.** One short paragraph: what Phase B becomes, what is deleted, and what stays.
2. **Data flow.** A mermaid diagram from the selected trial to the dialog. Name the real folders. Separate full data, processed data, trial analysis, rule card, model call, and screen. Say whether the dialog still POSTs and then writes, or reads a saved file.
3. **Single-trial analysis.** Can the medoid pipeline analyze Trial 7752 and Trial 7708? What inputs does a non-medoid lack (context, BEV, esmini CSV, annotations)? What is the smallest preprocess that makes `trial_<id>_analysis.yaml` honest? Where do the new files live relative to `clusterN/output/` and `results/batch8/collision-assessments/`?
4. **Store.** Propose the directory layout and one JSON or YAML sketch for a finished attribution. Include trial id, analysis path, movement result, selected rule-row id, statute citation, shares, missing facts, and the sentence. Say what happens to the current `collision-assessments/` files.
5. **Source catalog.** A table built from the web search: scenario family, rule in one sentence, share, statute, URL. State how retrieval picks the rows for one trial, and how a reason that cites an id outside that retrieval is dropped.
6. **LLM inputs.** A table: artifact, who may see it, who may not. The model may see the analysis yaml extract, the movement facts, and the retrieved rule passages with their URLs. It may not see raw tracks, API keys, or an open-ended web search of its own. BEV frames are evidence for the analysis yaml’s striking vehicle. Say whether the share step also receives images, and why.
7. **Prompt.** Design the share prompt. Put a partial prompt in the report, ready to become `prompt_templates/liability_share_prompt.txt`. It must require a rule-row id from the retrieved list, a short quote of that row, the analysis timestamps the row is applied to, and `no_match` when no retrieved row fits or when road class, speed limit, or the maneuver is missing. It must forbid a percentage, a court finding, and any source that was not in the retrieved list. The reason should read like a judge’s sentence: the recorded fact, the retrieved rule, and the share class that rule states. Leave the current Explain prompt in place until the share step exists. Show the JSON the model returns and the server fields added after lookup, including the source URL.
8. **Trial 7752 walkthrough.** Step by step with the files that exist today. End with the candidate lane-change row, the URL that supports it, the facts that match, the facts that are missing, and the share left unassigned. Do the same in fewer lines for 7342 and 7708, and name which catalog family each one falls into.
9. **Phase B change list.** For each current behavior (geometry gate, hold-lateral test, braking grid, Explain, assessed toggle, cross-cluster lookup), mark keep, change, or delete, with the file.
10. **Other phases.** A table of Phase A–F and the implementation plan sections. Required doc or code edits, or “no change.”
11. **Screen.** The layout from the visualization section, the searched pages it follows, and the component file that changes. Include the empty states: no contact, no matching rule, and a source link that failed to open.
12. **Test loop.** A table of trials in batch 7, batch 8, and batch 9. For each batch pick at least two trials that the archive can actually open: one with contact and one without, or one medoid and one other member when both exist. Batch 8 must include 7752, 7708, and 7342. Batch 9 should include the known contact trials 10230 and 10709 if those runs still load. For batch 7, name the trials only after you confirm the batch has motion and a clustering result. Do not invent ids.
13. **Build order.** Numbered tasks a later implementation agent can do without another design pass. Each task names files, a check, and what must not be rerun. Include building the source catalog, the check that rejects a reason whose source was not retrieved, then the test loop: run the selected trials, read the share, the sentence, and the source link, adjust the catalog or the screen, and run the same trials again. The second pass is part of the task, not a follow-up idea.

## Checks the report must include

- Clustering is not rerun. Batch 8 stays the dashboard batch. Esmini files stay `esmini_9_<trial_index>.csv` when the manifest says so.
- A collision flag (`passed: false`) is not an assessment. The assessed list stays the saved reports.
- Geometry still decides contact. The model does not invent contact time, a box size, a speed limit, a statute, or a URL.
- Every share reason in the report and in the designed output cites a passage retrieved from the source catalog. A reason that cannot name that passage is `no_match`.
- The screen is understandable without opening a second tab: share or no share, one reason sentence, one source link, and the timeline.
- After implementation, open `http://127.0.0.1:3000/batch/7`, `/batch/8`, and `/batch/9` on the server that is already running. Do not start a second `bun run dev`. For each selected trial, check the share, the sentence, and the source link against the catalog. If a reason cites a row the facts do not meet, adjust and run that trial again. Batch 8 starts with 7752, then 7708, then 7342.
