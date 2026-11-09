# Phase B — Evidence-first Replayer

**Status** · Complete, user accepted 2026-11-09 · R01–R03, R24 · [Plan](1016-1020implement_plan.md#4-phase-b--actor-local-replayer-explanation)

## At a glance

- **UI refinement** · Vehicle cards reserve the control row and offer Auto/Left/Right placement, muted leader lines, and an on/off toggle. Action text and measurements follow source intervals. Point events stay visible for 1.8 s with their actual timestamps. The old cluster summary remains available on demand. Chromium confirmed that the 9.70 s event stayed visible at 10.20 s, Left placement worked, and wheel zoom redrew the paused canvas without scrolling the page.
- **Compatibility** · Saved ZIPs and the legacy medoid YAML remain readable. The [migration plan](1016-1020implement_plan.md#431-actor-cards-and-migration-from-the-medoid-narrative) specifies the actor narrative schema, dual readers/writers, and retirement gate.
- **Manual redraw** · Removed the top-left redraw control after a reported freeze. It forced a full Pixi/WebGL teardown and rebuild for every pane while old viewer references could still be present. Normal trajectory/selection updates and pane resizing already have automatic paths. Resize and camera updates now skip disposed viewers.

- **Delivered** · 15 Batch 8 medoid annotation files and manifest hashes. The original Replayer reads them through a same-origin, read-only route. It has upright actor labels, conflict/collision jumps, and an evidence dialog with units, provenance, and Phase A status and source links when available.
- **Verified** · Chromium loaded the original `/batch/8` with the archived Case Study 3 save and retained the **Cluster 0: Pass First Safe** caption. The **Near miss · 9.70 s** button opened CuttingIn evidence with **4.45 m**, **2.25 s**, and `derived` status. The Pixi canvas showed Ego **Decelerating** and CuttingIn **Near miss** and **Cut-in conflict**. The separate archived preview also passed scrubbing and label tests.
- **Acceptance** · User approved Phase B and authorized Phase C on 2026-11-09. Browser evidence includes the original page and local archived Case Study 3.

## What you need to check

- [x] Phase B accepted by the user on 2026-11-09 and committed as `5043b30`.

On your laptop, use [the README SSH steps](../README.md#option-a--development-mode-default-laptop-workflow) and open [Batch 8](http://127.0.0.1:13000/batch/8). Load Case Study 3 in **Saves** and select **C0: Pass First Safe**. Jump to **9.70 s** and pause. Check that the card names, behaviour, and evidence are easy to associate with their vehicles when zooming. **Vehicle cards** toggles the overlays. **Cluster summary** opens the previous caption. Approve Phase B when this presentation meets your needs.

## Appendix

| Area | Change and evidence |
| --- | --- |
| Analyzer | Added `action_annotations.py`, `action_annotation_schema.py`, and `tests/test_action_annotations.py`. Updated `dataset_builder.py`, `cluster_paths.py`, and `controller.py`. Deterministic conflict records require an identified actor and timestamp. |
| Existing results | Added [backfill script](../scripts/build_phase_b_annotations.py). Run `python3 scripts/build_phase_b_annotations.py --batch-id 8`. Generated 15 medoid files across three analyses. [Example YAML](../results/batch8/3_cluster_s=0.8032/cluster0/processed/action_annotations.yaml). |
| Dashboard | Updated `Replayer/index.tsx` and the Saves panel. Added read-only evidence and local Case Study 3 routes and the optional archived preview. Nested Phase A evidence requires a matching trajectory hash. |
| Checks | 28 Analyzer tests passed. TypeScript and Python compilation passed. Dashboard evidence API returned matched data and source, rejected a wrong trial, and rejected path traversal. |
| Browser boundary | Verified the new local Saves button at `localhost:3000/batch/8`, including the C0 caption, 9.70 s evidence, and Pixi labels. The archive has motion for 3,000 of 3,869 analysis trials, including C0’s medoid. The existing scatterplot disposal error also appeared outside Replayer. |

**Handoff** · Phase A archive and production provenance stay separate. [Phase C](PhaseC.md) may consume the structured action artifact and status fields after B is accepted. `actor_narrative.yaml` is planned work; legacy medoid output and saved ZIPs remain supported.
