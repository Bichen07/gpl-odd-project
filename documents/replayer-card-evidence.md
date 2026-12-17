# Replayer card: what was read, what code changed, what the output does now

Trial 7342 was analyzed again on 16 December 2026. Trial 7021 still holds the older notes. PDF line numbers are from `pdftotext -layout`. A two-column page can put both columns on one extracted line. Web pages have no page number.

## 1. The card must say the action and the cause

### What was read

Kim, Rohrbach, Darrell, Canny, and Akata, [Textual Explanations for Self-Driving Vehicles](https://openaccess.thecvf.com/content_ECCV_2018/papers/Jinkyu_Kim_Textual_Explanations_for_ECCV_2018_paper.pdf), ECCV 2018. They do not prompt a language model. A person writes two fields, and a video-captioning LSTM is trained to reproduce that pair.

The annotation task is on PDF page 8, lines 45–56. The worker is told to imagine being a driving instructor and is selected for knowing US driving rules. For each interval they say what the driver is doing, especially when the behavior changes, and why. Each action has a start time and an end time. Two boxes are required, because one box led people to skip the reason:

> To ensure that the annotators provide us the driving rationales as well as descriptions, we require that they separately enter the action description and the action justification: e.g., “The car is moving into the left lane” and “because the school bus in front of it is stopping.”. In our preliminary annotation studies, we found that giving separate annotation boxes is helpful for the annotator to understand the task and perform better.

Figure 3 on the same page, lines 15–23, is that split. The left column is only the maneuver. The right column is only the reason.

| | Action description | Action explanation |
| --- | --- | --- |
| 1 | The car is driving | as there is nothing to impede it. |
| 2 | The car is moving into the right lane | because it is safe to do so. |
| 3 | The car moves back into the left lane | because the school bus in front of it is stopping. |
| 4 | The car drives in the left lane | in order to pass the school bus. |
| 5 | The car moves into the right lane | since it has now passed the school bus and it is taking the right fork. |

The action line is supposed to be the maneuver. “Starts decelerating” matches that column. It is not a mistake in their design. The second column is the justification, written as its own clause. Their connectors are “as”, “because”, “in order to”, and “since”. Rows 2 and 4 are a safety judgment and a purpose (“because it is safe to do so”, “in order to pass the school bus”). PDF page 9, lines 29–34: the justification vocabulary is larger than the description vocabulary (1,668 words against 906), and the concepts they list include “safety”.

The generator is described on PDF page 7, lines 3–9. In the training string the two fields are one sentence, joined by a synthetic token `<sep>`. The LSTM generates that sequence. Figure 1, PDF page 2, lines 34–36, shows the same join with a plus sign: “The car is driving forward + because there are no other cars in its lane.” PDF page 6, lines 28–33: if the controller accelerates because it sees a green light, the justification must name that evidence, “because the light has turned green.” PDF page 7, lines 16–20: the text model also receives the controller’s acceleration and change of course. Strong alignment reuses the controller’s attention. Weak alignment pulls the explanation’s attention toward it. A third variant, rationalization, explains the output with no attention link. PDF page 3, lines 6–9: the human text is itself an observer’s rationalization. They say they cannot record what the driver was thinking.

### What our prompt defines

The model writes `agent_notes` only. There is no shared `description` sentence, and the time bar does not repeat one. For a `closed_loop` agent the note is the maneuver, then “because”, then the observed relation, in at most 20 words.

Each agent line in the trial context has one status, and the same rule applies to every agent. `closed_loop` may state a motive. `storyboard` says the scenario starts the maneuver when the recorded condition is met, and does not give that vehicle a motive. `stationary` gets no note. `unknown` describes the observed motion and does not invent a trigger. Ego’s controller in this catalog is `externalController`, so Ego is `closed_loop`. When the filled scenario file is missing, the other vehicles are `unknown`.

The prompt forbids a driver intention beyond that status, a safe-gap judgment, and a liability share. “Because it is safe” and “in order to pass” stay out. The justification is who is ahead, behind, alongside, or beside, and whether the gap is closing or opening. A note longer than 180 characters is dropped. The sentence rule is an instruction to the model.

### Other sources for the same card rule

Sima and others, [DriveLM](https://arxiv.org/pdf/2312.14150). PDF page 2, lines 5–7:

> Starting from the localization of key objects, humans estimate object interactions before taking actions.

PDF page 5, lines 30–33 orders the object, then the interaction, then the action. Line 34 says “possible safe actions.” The word “safe” was not copied.

Peng and others, [LC-LLM](https://arxiv.org/pdf/2403.18344). PDF page 5, right column, lines 51–60. The trace is “notable features and potential behaviors,” and the features include vehicles “ahead, left front, and right front.” The 1.5 km/h and 0.4 m/s² cutoffs were not copied.

NVIDIA and others, [Alpamayo-R1](https://arxiv.org/pdf/2511.00088). PDF page 11, lines 47–49:

> capturing concise and interpretable cause–and–effect relationships rather than verbose descriptive narratives.

PDF page 12, lines 36–37: evidence comes from the history window, and “only decision-relevant factors are included.” Their page 5 sentence that the model must explain why a maneuver is “safe and legal” was not copied.

### Code that was modified

Before this change, the vehicle card printed `agent_notes.note` and nothing else. “Starts decelerating” was the whole card.

After this change:

- `app/dashboard/src/app/replayer/actorHighlights.ts`, lines 1–8. New function `replayCardText`. If the note already contains `ahead`, `behind`, `alongside`, `left`, `right`, `closing`, `opening`, `overlap`, `near`, `contact`, or `pass`, the card keeps the note. Otherwise, if the timeline sentence is at most 140 characters, the card shows that sentence.
- `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/panels/Replayer/index.tsx`, line 2225. The card text is now `replayCardText(note, noteEvent.label)`.
- `app/llm_pipeline/prompt_templates/single_trial_analysis_prompt.txt`. The note is one sentence: the maneuver, then “because”, then the observed relation, in at most 20 words. The form is “The car is moving into the left lane because the school bus in front of it is stopping.” A verb alone is not a note.

### How the output changed

The YAML bytes did not change. With Trial analysis on, these cards changed.

Trial 7342:

- 3.5 s, CuttingIn. Before: “Starts accelerating from a stop.” Now: “CuttingIn starts moving while still ahead of Ego.”
- 5.4 s, Ego. Before: “Accelerates as the gap closes.” Now: “Ego accelerates toward CuttingIn ahead-left.”
- 8.2 s, Ego. Before: “Starts decelerating.” Now: “Ego begins decelerating as CuttingIn closes ahead-left.”
- 9.7 s, Ego. Before: “Longitudinally overlaps CuttingIn.” Now: “CuttingIn moves alongside Ego as their lengths overlap.”

These Trial 7342 cards stayed the saved note, because the note already states the relation: CuttingIn at 5.4 s (“Ahead-left of Ego”), CuttingIn at 8.2 s (“Ahead-left, gap closing”), CuttingIn at 9.7 s (“Moves alongside Ego”), and both vehicles at 10.5 s and 10.697 s.

Trial 7021:

- 7.1 s, Ego. Before: “Accelerating toward CuttingIn.” Now: “CuttingIn turns right as Ego accelerates and closes from behind.”
- 8.3 s, Ego. Before: “Begins decelerating.” Now: “Ego begins decelerating with CuttingIn ahead-left and the gap closing.”
- 18.4 s, Ego. Before: “Passes stationary Parking.” Now: “Ego passes Parking while decelerating.”
- 19.45 s, CuttingIn. Before: “Rear-ends Ego.” Now: “CuttingIn rear-ends Ego; replay confirms contact.”

At 10.2 s, Ego’s note “Passes CuttingIn after near miss” stays, because it already contains “near.” The card does not pick up the 1.0 m clearance written on that later timestamp.

## 2. Speed and gap stay off the card

### What was read

Yuan and others, [RAG-Driver](https://arxiv.org/pdf/2402.10828). PDF page 2, lines 42–44: the outputs are “(1) the driving action and (2) justification of that driving action along with (3) numerical control signals.” PDF page 3, lines 52–55 names Action Explanation, Action Justification, and Next Control Signal Prediction.

Shneiderman, [The Eyes Have It](https://www.cs.umd.edu/~ben/papers/Shneiderman1996eyes.pdf). PDF page 1, lines 13–14: “overview first, zoom and filter, then details on demand.” PDF page 2, lines 20–21: “Select an item or group and get details when needed.”

### Code that was modified

The click dialog was already opening the measured speed and gap. It was not rewritten.

The new limit is inside `replayCardText` (`actorHighlights.ts`, lines 6–7): a timeline sentence longer than 140 characters is not placed on the card. Trial 11992’s paragraph is past that length, so the old speed-and-gap sentence stays off the car.

`single_trial_analysis_prompt.txt`. The note is that because-sentence, in at most 20 words, and must not add a background vehicle’s distance or a measurement from another timestamp.

### How the output changed

Trial 7342 at 8.2 s now shows the cause, “CuttingIn closes ahead-left.” It does not show the speeds stored under `conflict_metrics` (Ego 4.38 m/s, CuttingIn 3.38 m/s). Those numbers remain on the click. Trial 11992’s long sentences remain in the YAML and are not drawn on the vehicle.

## 3. A note may be 20 words

### What was read

The accepted answer on [Length limit of default annotation title and subtitle](https://stackoverflow.com/questions/7274834/length-limit-of-default-annotation-title-and-subtitle-on-mkmapview) measured a standard map subtitle starting to ellipsize near 48 characters. That measurement set the old 55-character drop. The because-sentence in Kim’s Figure 3 is 18 words and about 88 characters, and a 20-word sentence is the limit now used.

### Code that was modified

`selectedAnalysis.ts` line 68 now drops a note only when it is longer than 180 characters. A 20-word sentence stays.

`single_trial_analysis_prompt.txt` says “at most 20 words” for the note. It no longer says “under 55 characters” or “at most 18 words.”

`app/llm_pipeline/docs/analysis_nouns.md`, line 35. The `motive_summary` cell was changed from “2–4 sentences, one paragraph” to “one short sentence,” so the noun list matches the prompt.

### How the output changed

The saved Trial 7342 notes are still the old file. The next note can be the because-sentence, up to 20 words. “The car is moving into the left lane because the school bus in front of it is stopping” fits that limit.

## What the new Trial 7342 file shows

At 8.2 s Ego’s note is “Ego decelerates because CuttingIn is ahead-left and the center gap is closing.” CuttingIn is `unknown` because `scenario_1328.xosc` is missing. Its note describes the motion and does not give a motive: “CuttingIn changes heading and moves laterally toward Ego.”
