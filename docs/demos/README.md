# Phase F demonstration inputs

Run `python3 docs/demos/verify_inputs.py` from the repository root to check all three local input manifests. Each manifest pins source paths and SHA-256 values. The `results/` tree is local and ignored by Git, so a missing file requires the corresponding Analyzer output to be restored or rebuilt before the demonstration.

Start the Dashboard and SSH tunnel using the laptop workflow in the repository README. The demonstrations are prepared from existing artifacts. The complete independent browser walkthrough remains to be verified and recorded in the [current progress log](../../plan1016-1020/Current_Progress.md). Check the [historical input paths](../../plan1016-1020/evidence/Compatibility_Audit.md) before running the verifier.

## Single collision review

- Open Batch 8 and load `lab_casestudy3-3.zip` under **Saves → Payload saves**. In **Clustering**, keep **Sort By: Silhouette** and hover over the coloured clustering-result bars to inspect their tooltips. Select the result whose tooltip reports `nClusters: 6` and `Silhouette: 0.5947`; select its **C1** medoid (trial 12152). Then ask `Summarize trial evidence` in Conversation. The result bars have no persistent textual run name, so matching the tooltip is necessary in the current interface; this exact interaction is not yet independently browser-verified.
- Expect the derived CuttingIn collision at 14.64 s, `insufficient_data`, and unavailable first detection and measured capability. Inspect the linked capability and visibility evidence.
- Reset by unloading the selected analysis or reloading the page. First detection and legal responsibility cannot be reconstructed from this trajectory.
- Source identities are in `single_case_collision/manifest.json`.

## Guided visual analysis

- Open Batch 8. Open **Saves → Payload saves → lab_casestudy3-3.zip**. Choose `3_cluster_s=0.8032` and select **C0: Pass First Safe**, trial 8026. In Time mode, seek to 9.70 s and pause.
- Open CuttingIn's card and ask `What was the selected actor doing here?` in Conversation. Expect derived near-miss and cut-in evidence with source citation. Check Play advances the clock and Pause freezes it.
- Reset by unloading the analysis or reloading the page. Actor intent and actual detection remain unavailable.
- Source identities are in `guided_analysis/manifest.json`.

## Cross-scenario coverage

- Open `/batch/8?section=cross-scenario` or `/batch/9?section=cross-scenario`. Open **Run-pair details**.
- Expect two distinct populations. Batch 8 has three clusterings of one cohort. Its speed range is about 2–4 m/s and Batch 9 is about 7–14 m/s. Check the duplicate-cohort and no-common-speed-support reasons and open both native exports.
- Reset by reloading the page. AVS version and runtime configuration are unverified, so a combined AVS-specific boundary is unavailable.
- Source identities are in `cross_scenario/manifest.json`.
