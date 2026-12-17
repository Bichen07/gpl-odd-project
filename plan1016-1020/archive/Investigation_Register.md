# Investigation plan before changing single-trial analysis

17 December 2026 · Stage 1 · Historical register written before the investigation. See the [current roadmap](../Research_Roadmap.md).

**Decision to make.** What evidence must a single trial retain so a viewer can understand an interaction quickly and later analyses can check it? Batch 8 is the first test. Keep the existing application and generated results unchanged until the author reviews the report.

## Investigation register

| Order | What to inspect or look up | Question that must be answered | Evidence to save |
|---|---|---|---|
| 1 | Project tree, prior plans, paper, data inventory, local changes, existing Replayer review | What did the senior project already contribute? Which components exist, which have only been proposed, and what is the unit of analysis? | Data flow, file references, limitations, duplicate paths |
| 2 | Fresh 7342 medoid, older 7021, two safe medoids, raw motion, context, prompts, API, validators, UI | Who authored each field? Is each agent independent? What counts as important? Where can the interpretation be lost, duplicated or invented? | Timestamp audit from measurement to card, compatibility checks for old YAML, pair, cluster and liability |
| 3 | Scenario provenance, OpenSCENARIO, OpenDRIVE, controllers, timing and archive identity | Can we distinguish observations, programmed conditions, actual activations and driver intentions? Which map and phase facts are recoverable? | Inventory with reproducible checks and missing evidence |
| 4 | Public executable examples, standards, simulators and trajectory datasets | Which sources permit local reuse? Do they include roads, signals, controller dependencies and parameters? How would a new batch reach Payload and clustering? | Ranked sources, license and compatibility checks, dry-run protocol and stop conditions |
| 5 | Taiwanese road rules, signal and marking regulations, insurance PDF, accident appraisal, judicial data | Which source can support a duty, a conflict class, a contribution finding or a percentage? What should happen on yellow, a double yellow line or missing evidence? | Page-level coverage audit, authority hierarchy, event fields, conflicting and uncovered examples |
| 6 | Prior research on crash reconstruction, rule checking, legal retrieval, fault allocation, causal responsibility and LLMs | What did others actually predict and evaluate? Which studies transfer to Taiwan and simulation? | Primary sources, year, venue, sections, methods, metrics, weaknesses and transfer limits |
| 7 | Local model selection and official model/evaluation documentation | Could model quality explain errors? Which evidence, prompt, retrieval and model comparisons separate causes? | Blinded paired evaluation, labels, costs, uncertainty, decision criteria |
| 8 | Visualization papers and working web interfaces, Replayer source and latest UI behavior | How can a viewer identify actor, counterpart, action, timing and evidence without covering or shrinking the map? | Source-to-design reasoning and a controlled comprehension test. Respect removed highlight text and duration controls |
| 9 | Collision avoidability pipeline, clustering, pair summaries, projection, Q&A | Which downstream decisions need a verified event? Can a proposed trajectory or explanation contaminate original labels? | Dependency and regression matrix, negative controls, abstention rules |
| 10 | Thesis scope, experimental validity, resources and risks | What is a viable master's contribution? What would falsify it? What should be deferred? | Alternative comparison, minimum study, milestones, decision gates and questions for the author |

## Research and approval protocol

1. Read local material first for each project claim. Record the actual working-tree state and distinguish prior screenshots from current behavior. Check source data against a few difficult events before recommending a new schema.
2. Prefer original papers and official technical and legal sources. Identify the supporting section, study population, label and comparison. Mark abstract-only and inaccessible evidence. Separate published findings, local observations, inference and proposals. Identify sources that disagree or address a different task.
3. Compare at least five approaches including a simple deterministic baseline. Define feasibility, annotation effort, failure cases and evaluation before implementation. Record negative results and limitations alongside promising findings.
4. Write the review, sources, recommended roadmap and blockers in this folder. Use English. Preserve this checklist as the original scope. Cross-reference findings by topic.
5. Stop and record the issue if an essential answer needs the author's input. No API runs, prompt changes, regenerated outputs, new simulations, imports, database writes or UI changes in this phase. Author review precedes implementation.
