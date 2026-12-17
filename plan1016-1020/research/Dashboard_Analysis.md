# From a cluster claim to the recording

17 December 2026 · Design proposal · [Roadmap](../Research_Roadmap.md) · [Batch 8 audit](../evidence/Batch8_Audit.md) · [Application tasks](Application_Cases.md)

**Keep the existing Dashboard.** Make Report the starting point for reading saved results, preserve the Replayer as the only playback surface and retain the existing analysis tools for generating results. The first interaction worth testing is whether a user can find an exception to a cluster description and verify the exact trial and event that contradict it.

This review inspected the current source and saved Batch 8 artifacts. The layouts below are proposals. No UI changes or new user study took place.

## 1. What the current Dashboard does

The path suggested by the author contains the panel wrappers. [ScrollWorkspace](../../app/dashboard/src/app/batch/%5Bid%5D/_tabs/explore/components/dock/ScrollWorkspace.tsx#L406) embeds [AnalyzeClient](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/AnalyzeClient.tsx#L719) in tabs. It also hosts the Replayer, Parameter Space and Trajectory Projection. The standalone analysis route and the dock can share the same components. Preserve explicit deep links and the existing cross-scenario entry without a selected run.

| Current surface | Reusable behavior | Change to test |
|---|---|---|
| [Medoid analysis](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/MedoidAnalysis/index.tsx) and [MedoidPanel](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/components/MedoidPanel.tsx#L62) | Per-cluster frame selection, context, saved output and YAML download | Open the intended cluster by ID. Separate the representative from a specifically selected member. Put process controls behind **Run analysis**. |
| [ResultCard](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/components/ResultCard.tsx#L260) | Shows notes, outcome and contact details. Its slider calls local `setScrub` | Replace ambiguous “scrub to replay” with explicit **View at 8.20 s**. In the dock, navigate the actual Replayer. On a standalone page without a player, label the control as an event preview. |
| [Parameter-space pairs](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/ParameterSpacePairs/index.tsx) and [IcPairPanel](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/components/IcPairPanel.tsx#L37) | Pair facts, synchronized bird's-eye view (BEV) frames, contrast timeline and proposed critical divergence | Display the actual pair members above the interpretation. Link the claimed difference to a specific frame and measurements. Separate pair selection for inspection from selection for a model run. |
| [Cluster analysis](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/ClusterAnalysis/index.tsx#L84) and [SplitCardsPanel](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/components/SplitCardsPanel.tsx) | A per-cluster summary uses the medoid, context and touching pair contrasts. It already distinguishes missing contrasts from similar behavior | Show counts, exceptions and source coverage adjacent to the hypothesis. Separate computed [partition score](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/ClusteringScore/index.tsx) from a local description. |
| [Report](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/Report/index.tsx#L183) and [report route](../../app/dashboard/src/app/api/cluster-run-report/route.ts#L210) | Run overview, clusters, pair rows, boundary export, CART rules and suggested checks | The cluster click sends only a tab, and the medoid browser starts at index zero. Pair clicks expand text. Carry a target ID through navigation and let users return to the original row. |
| Model setup, ODD Q&A, Cross-scenario | Configuration, questioning and separate eligible archive comparisons | Preserve access. Do not require API setup to inspect existing results. Do not move these functions into the vehicle overlay. |

**Two meanings of summary.** A saved `cluster_summary.yaml` expresses a local interpretation. Report assembles a run-level view from files. Label review compares labels across the partition. These have different sources and versions. In the checked run the [review record](../../results/batch8/3_cluster_s=0.8032/cluster_analysis/cluster_label_review.json) contains “Pass-Slowdown” for C0 while the [saved summary](../../results/batch8/3_cluster_s=0.8032/cluster0/trial8026_medoid/output/cluster_summary.yaml) says “Pass First Safe”. Show which source supplied the visible label. The mismatch alone cannot date the underlying data or establish which label is correct.

## 2. Proposed reading flow with actual Batch 8 data

The arrows below represent user navigation. Opening a record reads saved data. It never starts generation.

```mermaid
flowchart TD
    O["Report · 3,869 trials"] --> S["C0 · 904 members"]
    S --> M["Representative · 8026 passed"]
    S --> X["Exceptions · 18 collisions"]
    X --> T["Selected member · 7021"]
    O --> P["C0–C2 · parameter-space pair"]
    P --> L["12827 · passed"]
    P --> R["8004 · collision"]
    M --> V["Existing Replayer · one clock"]
    T --> V
    L --> V
    R --> V
    V --> E["Verify the selected event and its source"]
    E -. "Return to saved selection" .-> O
```

### Two views of the same run

| Reading saved results | Preparing results |
|---|---|
| **Overview** shows member counts, exception links and comparable pairs. | **Run analysis** shows prompts, scope, prerequisites and expected outputs. |
| **Inspect** keeps the selected cluster, trial or pair visible. The evidence table and claim share a row. | **Run queue** shows the exact records that will be processed. Selecting a row for inspection leaves this queue alone. |
| **View in Replayer** opens the source time, with a return action that restores the table row. | **Review changes** identifies dependent products that could now be stale. No automatic rerun. |

### A. Overview and exceptions

**Batch 8 · 3 clusters · silhouette 0.8032**  
3,869 archived trials · 3,000 with a cluster label · 869 outside the labeled set

| Cluster | Saved behavior label | Collision KPI | Fraction | Representative | Inspect |
|---|---|---:|---:|---|---|
| C0 | Pass First Safe | 18 / 904 | 1.99% | 8026 · passed | **18 collisions**, including 7021 |
| C1 | Yield Safe | 0 / 753 | 0.00% | 7300 · passed | Compare with C2 |
| C2 | CuttingIn Side-swipe Ego | 1,343 / 1,343 | 100% | 7342 · collision | Review contact and pair evidence |
| Unlabeled | No cluster assignment | 410 / 869 | 47.18% | — | Inspect exclusions |

**Reproduction.** Group [odd_all_trials.json](../../results/batch8/3_cluster_s=0.8032/analysis/odd/input/odd_all_trials.json) by `cluster_label`, including null, and count `passed == false`. The labeled groups contain 1,361 failures. Adding the 410 unlabeled failures gives 1,771 of 3,869. Cross-check the [C0](../../results/batch8/3_cluster_s=0.8032/cluster0/trial8026_medoid/processed/cluster_aggregate.json), [C1](../../results/batch8/3_cluster_s=0.8032/cluster1/trial7300_medoid/processed/cluster_aggregate.json) and [C2](../../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/processed/cluster_aggregate.json) aggregates. A failed KPI still requires a separate geometry check before describing contact. Calculate replay availability and annotation coverage with independent ID joins. Equal totals alone do not prove identical membership.

Use a small horizontal bar with a common 0–100% baseline beside the fraction. Keep the count visible even when a short bar is almost invisible. Show cluster color only in the marker and existing replay border. Use text and shapes for outcome and evidence status. The label is an interpretation. A passed medoid does not imply that every member passed. Even a 100% failure group does not establish that every member had a side-swipe.

**Example task.** Activate **18 collisions** to preview a reversible subset in Parameter Space and Projection. Choose 7021. Open its own events in the full-size Replayer. Keep **Return to C0 · 18 collisions** visible in the Analysis header. A separate **View representative 8026** action avoids silently replacing the selected trial. Preserve the user's original filters and multi-selection on return.

### B. Compare the actual boundary trials

The run has [C0–C2](../../results/batch8/3_cluster_s=0.8032/parameter_space_pairs/c0-c2/pair.json) and [C1–C2](../../results/batch8/3_cluster_s=0.8032/parameter_space_pairs/c1-c2/pair.json) parameter-space packs. There is no C0–C1 pack in this directory. An absent pack is an unknown comparison. The trajectory projection can use a different pair. Never join the two on cluster numbers alone.

| C0–C2 at 8.00 s | C0 · Trial 12827 | C2 · Trial 8004 | Right minus left |
|---|---:|---:|---:|
| Ego speed | 7.5 m/s | 7.7 m/s | +0.2 m/s |
| Center distance to CuttingIn | 8.1 m | 8.2 m | +0.1 m |
| Boundary clearance | 3.8 m | 3.8 m | 0.0 m at displayed precision |
| Saved deceleration time | 8.00 s | 8.30 s | +0.30 s |
| Final outcome | Passed | Collision | Different |

Source values come from the [paired context](../../results/batch8/3_cluster_s=0.8032/parameter_space_pairs/c0-c2/process/context.md) at line 34 and the [saved contrast fields](../../results/batch8/3_cluster_s=0.8032/parameter_space_pairs/c0-c2/output/contrast.yaml). Differences above use displayed precision. The right-hand prose invokes the medoid's 8.20 s. The right member's saved `brake_t` is 8.30 s. A controller brake command and the causal effect of a 0.30 s change remain unverified.

The C1–C2 [contrast](../../results/batch8/3_cluster_s=0.8032/parameter_space_pairs/c1-c2/output/contrast.yaml) compares 7313 and 12519. It gives a 9.20 s divergence with an 8.20 s frame name. Show the time of the cited frame and any offset. Review an unexplained mismatch before offering synchronized navigation.

**Layout.** Two existing replay panes share one clock. In Analysis, place the two names and observations in aligned columns. Below them show a small speed-versus-time plot for those same trials with direct labels and distinct line styles, and a separate clearance plot in meters. A shared cursor reveals both values and the difference. Default to elapsed simulation time after verifying clock origins. Event-relative alignment is optional and must name its anchor and preserve both source times. End each line at the last valid sample. Mark a finished pane “Recording ended” and withhold subsequent differences. For a local frame excerpt use the nearest supported BEV and disclose its time. Preserve source uncertainty instead of interpolating a conclusion.

Keep the **observed difference**, **model interpretation** and **testable intervention** visually distinct. A formula such as “earlier braking prevented the collision” cannot follow from a two-recording comparison. Link to [avoidability](Application_Cases.md#c-avoidability) only when the source and intervention assumptions can be inspected.

### C. Keep the map large

- In the existing Analysis panel, show **Overview**, **Cluster**, **Pair** and **Trial** as reading destinations with a persistent context line. Keep **Run analysis** separate from reading. Retain the existing model setup, prompts, frame selection, dry run, logs, stop controls, downloads and readiness reasons.
- An explicit **Open in Replayer** action reveals the existing player and returns keyboard focus to its controls. Do not add a second map or a second running clock. Keep the existing viewport dimensions, short vehicle-specific observations, and measurements on demand. No narrative below the map and no timed highlight requirement.
- If a compact layout would make either replay pane unreadable, retain the aligned numeric comparison and provide explicit left/right inspection with time preserved. Test at actual dock widths, browser zoom and keyboard-only operation. Keep the two values visible together during comparison.
- Keep expensive controls off the reading path. Switching tabs, inspecting a row or seeking must never start a model request, overwrite YAML or regenerate a boundary.

## 3. A comparison of possible designs

| Candidate | Useful for | Failure to test | Decision |
|---|---|---|---|
| Existing separate tabs | Running one product at a time | Readers lose the selected cluster and rely on memory | Baseline |
| One long report | Export or linear review | The compared records leave the viewport | Retain for export |
| Cluster network or matrix | Discovering gaps across many clusters | Two available edges among three clusters add little information. An absent edge can look like similarity | Defer until users need many-pair lookup |
| Two trials overlaid on a single map | One trial with an alternative Ego path and identical traffic | Two independently recorded traffic worlds can appear to be one | Limit to labeled counterfactuals |
| Linked overview, comparison table and existing Replayer | Checking an aggregate against a real event | Wrong IDs, stale artifacts or invisible selection state | First prototype after approval |

## 4. Data and interaction contract

1. Preserve batch, scenario and recording identity, Ego, clustering run and revision. Carry the selected cluster, member trial or ordered pair IDs, pair type, event ID and original clock. The C0–C2 pack uses trial IDs 12827/8004 and simulator indices 3673/2045. Its embedded source batch fields are 9. Resolve IDs through the run manifest before navigation.
2. Keep inspection focus, active plot filters and model-run checkboxes separate. On run change invalidate cluster-specific comparisons. Rebind a trial only when recording identity matches. For absent motion show the source and reason, with no automatic medoid fallback.
3. Share one normalized event representation between the [client parser](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/utils.ts#L31), Replayer, [medoid reader](../../app/llm_pipeline/python/llm_pipeline/cluster_cards.py#L55), pair, summary and label reviewer. The current notes-only 7342 produces an empty downstream timeline. Test the six saved examples before changing display text. Legacy descriptions stay available as historical text. Collapse mixed duplicates and preserve simultaneous agents.
4. Check upstream artifact digests. Distinguish absent, blocked, saved with unknown provenance, stale and verified against current inputs. “Saved” describes existence only. Regeneration remains explicit. An updated medoid can affect touching contrasts, dependent summaries and label review. Keep numerical clustering and historical files intact.
5. The [report route](../../app/dashboard/src/app/api/cluster-run-report/route.ts#L278) currently checks only the left outcome for non-null before testing inequality. A missing right outcome can appear to flip. Require both booleans, with unknown otherwise. The current [rate chip](../../app/dashboard/src/app/batch/%5Bid%5D/analyze/panels/Report/index.tsx#L206) styles null like zero. Show a neutral “Unavailable” and an explicit denominator. Treat both as code-review findings pending fixture tests.
6. Provide named buttons for navigation, visible focus, keyboard operation and full labels. Pair comparisons must expose units, identical scales, coverage and a text equivalent. Restore selection, scroll and focus after returning. No live database operation is required for these checks.

## 5. What supports these decisions?

The papers below support different parts of the design. Empirical results from other domains motivate tests here. The proposed layout has no measured advantage yet.

### Empirical evidence

**Waqas Javed, Bryan McDonnel and Niklas Elmqvist, [Graphical Perception of Multiple Time Series](https://www.cs.au.dk/~elm/pdf/multilinevis.pdf), IEEE TVCG 16(6), 2010.** Sections 4–5, Tables 2–3 and Figures 9–11 describe a within-participant comparison with 16 engineering students. They viewed randomized positive series, 2, 4 or 8 at a time, using standard lines, braided graphs, small multiples or horizon graphs. They judged local maxima, slopes and dispersed differences. The layout affected task time, with shared space useful for local comparisons and separated plots useful across wider spans. Visualization type had no significant overall correctness effect. Use two labeled lines to inspect one instant and aligned rows for longer changes. Their static experiment did not test negative acceleration, moving cursors, traffic expertise or explanation quality.

**Chase Stokes, Vidya Setlur, Bridget Cogley, Arvind Satyanarayan and Marti A. Hearst, [Striking a Balance: Reader Takeaways and Preferences when Integrating Text and Charts](https://vis.csail.mit.edu/pubs/vis-text-balance/), IEEE TVCG, 2023.** [Paper](https://vis.csail.mit.edu/pubs/vis-text-balance.pdf), §§4–6. The study asked 302 people to rank presentations ranging from charts with little text to prose and to describe takeaways from annotated univariate line charts. Rich annotation was often preferred. Statistical and relational wording changed the kinds of comparisons readers reported. Include an explicit relation and its measured value in the pair view. Avoid treating fewer words as a guarantee of comprehension. A moving vehicle card competes with the scene for attention, which their static charts did not test. Evaluate glance recognition separately from evidence inspection.

**Zana Buçinca, Maja Barbara Malaya and Krzysztof Z. Gajos, [To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI in AI-assisted Decision-making](https://doi.org/10.1145/3449287), Proceedings of the ACM on Human-Computer Interaction, CSCW1, 2021, article 188.** [Author paper](https://zbucinca.github.io/assets/pdf/publications/bucinca2021trust.pdf), §§3–4, Tables 1–3. In a food replacement task, 199 participants encountered three interventions encouraging independent thinking, two simpler AI explanation designs or no AI. Overall objective differences between intervention and simple explanation groups were nonsignificant. When the AI recommendation was wrong, interventions improved performance, with a cost in subjective ratings. Include plausible wrong captions and report erroneous acceptance separately. Test optional evidence-first review only if error acceptance remains high. The task did not involve traffic experts or mandatory legal decisions.

### Frameworks and domain precedents

**Michael Gleicher, Danielle Albers, Rick Walker, Ilir Jusufi, Charles D. Hansen and Jonathan C. Roberts, [Visual Comparison for Information Visualization](https://graphics.cs.wisc.edu/Papers/2011/GAWJHR11/paper.pdf), Information Visualization 10(4), 2011.** Sections 2–3 and Figure 2 organize existing systems by juxtaposition, superposition and explicit relationships. The taxonomy accommodates combinations. Use adjacent scenes, overlaid speed and an explicit signed difference where inputs are comparable. This is design vocabulary from a survey. It provides no controlled accuracy advantage for this combination.

**Arvind Satyanarayan, Dominik Moritz, Kanit Wongsuphasawat and Jeffrey Heer, [Vega-Lite: A Grammar of Interactive Graphics](https://idl.cs.washington.edu/files/2017-VegaLite-InfoVis.pdf), IEEE TVCG 23(1), 2017.** Figure 1 and the selection grammar show how an input event, selected data and a membership predicate can coordinate multiple views. The demonstration evaluates expressiveness through examples. Use one explicit scope for selecting a cohort and another for opening a record, with clear reset behavior. This requires no new chart library. It supplies no measured evidence that users understand the result.

**Yijie Hou, Chengshun Wang, Junhong Wang, Xiangyang Xue, Xiaolong Zhang, Jun Zhu, Dongliang Wang and Siming Chen, [Visual Evaluation for Autonomous Driving](https://virtual.ieeevis.org/year/2021/paper_v-full-1480.html), IEEE VIS 2021.** The conference figure, panels a–e, links a simulation scene, time-varying performance, factors and movement. The abstract describes working with domain experts on component-level evaluation. The full paper was unavailable for this review. No numerical task advantage is inferred. The common element is time-linked inspection. This archive lacks the component signals needed to replicate their attribution.

**Tamara Munzner, [A Nested Model for Visualization Design and Validation](https://cs.ubc.ca/labs/imager/tr/2009/NestedModel/NestedModel.pdf), IEEE TVCG 15(6), 2009.** The four-layer model and validation discussion separate domain goals, task and data abstraction, encoding and interaction, and execution. Apply that separation to independent claim labels, source joins, user tests and latency measurements. A rendering benchmark cannot establish correct interpretation. This paper is a methodological framework without a driving benchmark.

### Web design and accessibility

- The UK Government Digital Service [Tabs guidance](https://design-system.service.gov.uk/components/tabs/) under “When not to use this component” identifies the memory cost of comparing across tabs. Its [Table guidance](https://design-system.service.gov.uk/components/table/) recommends comparison by rows and columns with scoped headers. Keep tabs for independent tasks. Put the two trial values in one table with units.
- The W3C [ARIA Tabs Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) keyboard guidance recommends automatic activation only with negligible latency. Use manual activation for remote or heavy results. Respect arrow navigation and Enter/Space behavior.
- W3C [WCAG 2.2](https://www.w3.org/TR/WCAG22/) criteria [1.4.1](https://www.w3.org/TR/WCAG22/#use-of-color), [2.1.1](https://www.w3.org/TR/WCAG22/#keyboard) and [2.4.11](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) motivate redundant status labels, keyboard-accessible evidence links and unobscured focus. These are design constraints. Conformance requires testing the actual interface.

## 6. Evaluation before rollout

| Stage | Comparison with the same inputs | Observable failure |
|---|---|---|
| Offline compatibility | Raw artifacts versus normalized trial, pair, summary, review and Report inputs | Any lost event, mixed-record citation, duplicated mixed row or change to numerical clustering |
| Navigation pilot | Existing tabs versus targeted links, with wording and available facts held fixed | Wrong trial opened, slower correct lookup, selection lost on return, or an accidental model request |
| Primary review study | Same navigation, facts and wording, manual lookup versus direct event-to-evidence links | No gain in independently scored decisions or more confident acceptance of a wrong claim |
| Optional explanation study | Deterministic wording versus constrained LLM wording on the same verified facts | Model adds cost or unsupported motives without improving understanding |

Use **supported / contradicted / insufficient evidence**. A universal safe claim about C0 is contradicted by 18 failures. A claim that earlier braking alone prevented contact in 12827 has insufficient causal evidence. The 8.00 s speed difference is supported at the reported precision. Keep these examples for training and regression only.

For a pilot, use 6–8 reviewers to find ambiguous tasks and estimate variability. Randomize order, balance scope and truth labels, and assign matched but distinct clips to each condition. Do not repeat the same encounter for one reviewer. Separate unmodified outputs from deliberately corrupted claims. Group by recording and related pair when splitting data. Predefine reviewer-level mean balanced accuracy across the three decisions as primary. Report wrong-claim acceptance, correct-answer time, wrong-trial visits, missing evidence and confidence as diagnostics. Choose the final sample after pilot estimates. Include participants and trial groups in uncertainty estimates. No numerical improvement is presumed.

**Smallest useful release after approval.** One C0 counterexample link, one verified C0–C2 pair comparison, one return path and one failure state. Keep the existing tabs until the targeted-link comparison justifies more restructuring.
