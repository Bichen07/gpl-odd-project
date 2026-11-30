# Selected-trial analysis and BEV validation

## Saved output reset · 2026-11-27

The existing Liability attribution outputs for Batches 7–9 were cleared from the Dashboard's results tree. The reset moved 14 generated YAML files and 29 report/index files to a temporary recovery copy. The Dashboard API returned empty assessment lists for all three batches and no saved assessment for C2 / Trial 7342. The original C2 `medoid_trial.yaml` retained its SHA-256. The saved-output links below describe earlier tests and may now be absent.

## Trial pack layout and progress

Medoid trial analysis now uses `output/trial<ID>_medoid_analysis.yaml`. The migration renamed 32 existing YAML files, including 10 archived copies, and checked that every file retained its SHA-256. For Trial 2925 the archived YAML uses the simulator index `trial_795`; the run manifest binds that index to Trial 2925 for the filename. Readers prefer the new name and still accept `medoid_trial.yaml` in older copies.

### Shared single-trial implementation

Both the medoid builder and Liability attribution call `process_trial_to_dir()` to generate the trajectory, action, BEV and trial context. Both use `prepare_single_trial_pack()` and `interpret_single_trial()` for the first model call. The shared prompt template receives the trial reference and context filename as parameters. The default is six BEV frames, with explicit image selections and the CLI's all-frames option still available.

The medoid entry point adds cluster metadata and can continue to cluster summaries. The Liability entry point attaches verified replay evidence when available, enforces Replay timestamp checks and uses a second model call for the liability product. Source availability and explicit settings can affect the result even when both entry points use the same implementation.

An offline parity check used Trial 7342 from the same esmini recording, map, clock and rendering settings in both entry points. The trajectory, action, annotations and description matched byte for byte. Visibility and capability matched after normalizing timestamps and output paths. The conflict timeline, all eight rendered frame times, the six model-input frames and the interpretation schema matched. This check did not call a model provider or publish into the Dashboard results tree.

For each run, a regular trial is stored in `clusterN/trial<ID>/` and the active medoid is in `clusterN/trial<ID>_medoid/`. Trials assigned label −1 use `noise/trial<ID>/`. A selected trial uses the same action labeller, context formatter, Tier 2 BEV renderer and medoid analysis template. It writes the following artifacts without running cluster-level analysis.

```text
clusterN/trial<ID>/
├── raw/
│   ├── cluster.json
│   └── trajectory.csv
├── processed/
│   ├── action_annotations.yaml
│   ├── action.yaml
│   ├── context_trial<ID>.md
│   ├── description.txt
│   ├── map_overview.jpg
│   └── snapshots/
└── output/
    └── trial<ID>_analysis.yaml
```

Medoid run artifacts include `trial<ID>_medoid_analysis.yaml`, `cluster_summary.yaml`, and `context_medoid.md` under the medoid pack. Clip metadata belongs to `processed/clip_time.json`. When a trial already has artifacts from a different workflow, Liability attribution stores its generated inputs under `processed/liability_inputs/<version>/` and records the exact version in its report. Saved inputs can be reused when the verified recording, map, and individual file hashes match. Missing or changed data triggers generation. If there is no verified recording, the Dashboard stops with a source error before making a model request.

The sidebar progress bar and Dashboard terminal show recording verification, trajectory/actions, BEV, context, single-trial analysis, liability review and saving. Percentages represent milestones. The stages use the original archive; visiting the trial only opens any saved result.

Migration tool: `python3 scripts/migrate_trial_packs.py` previews and `python3 scripts/migrate_trial_packs.py --apply` applies. Migrated 65 packs and 1,481 file entries. Historical indexed annotation paths still resolve through the expected cluster/trial identity and byte hash. Phase E and original clustering snapshot fingerprints remain compatible. Pair packages and older highlight folders keep their pair-specific paths and simulator indexes. The alternate Trial 12152 annotations are archived inside its medoid pack without replacing the indexed copy.

Tested migrated C0 with byte hashes and both old and new BEV URLs, C2 medoid markers in Chromium, and Trial 12152 conditional evidence. Trial 7981 generated the full deterministic pack from its real recording in a temporary directory and reused 33 verified input files on a second preparation. Isolated route tests exercised saving medoid and regular packs and emitting progress from 10% to 100% with stubbed model responses. A Chromium test displayed the 40% BEV stage and cleared the progress bar when a mocked request returned an error. No provider calls were made for these checks.

## Current workflow

In Batch 8, load **Saves → Payload saves → lab_casestudy3-3.zip**, select one trial, open **Liability attribution**, and click **Analyze liability attribution**. Configure Luna or Gemini 3.1 Flash-Lite in **Analysis → Model setup** before generating a timeline.

1. The server resolves the saved run, trial and motion archive. It derives candidate events from that trial’s trajectory and exact-trial evidence. Matching trial annotations and geometry may be reused after identity verification.
2. Analyzer builds the selected trial's trajectory, actions, sentence timeline, and BEV frames using the medoid context formatter. The model receives the shared `medoid_trial_prompt.txt` with the selected-trial introduction and returns 6–15 decision events. The server validates their order and replay times, grounds the final contact entry, and saves `output/trial<ID>_analysis.yaml` inside the selected trial pack.
3. Replayer loads the saved timeline for an analyzed cluster member. A selected medoid with an original timeline uses the medoid pack’s `output/trial<ID>_medoid_analysis.yaml` for the time bar. The Liability attribution pane reads its own assessment.
4. The Share endpoint receives the same trial’s analysis hash and generated timeline. The existing rule checks determine whether a percentage can be assigned. A missing road rule, lane entry, spacing or impact predicate leaves the split unassigned.

Earlier Share code checked the trial ID when adapting a medoid narrative. The functional gap was the lack of a fresh timeline for arbitrary selected members. The new path uses no medoid narrative. The original Analysis medoid cards remain available.

## Shared prompt verification · 2026-11-27

| Batch 8 case | Timeline source | Observed result |
| --- | --- | --- |
| C2 medoid · Trial 7342 | [trial7342_medoid_analysis.yaml](../results/batch8/3_cluster_s=0.8032/cluster2/trial7342_medoid/output/trial7342_medoid_analysis.yaml) | The Dashboard status API returned the exact eight original entries. Chromium showed all eight after loading `lab_casestudy3-3.zip`. Clicking 10.70 s paused on the final replay frame at 10.697 s and displayed the original collision description. |
| Trial 7981 · three clusters | [trial_7981_analysis.yaml](../results/batch8/3_cluster_s=0.8032/selected_trials/trial_7981/output/trial_7981_analysis.yaml) | Six decision events and six BEV frames. Chromium loaded the saved result when switching from C2 and clicked its 16.39 s contact marker. CuttingIn's center was 5.09 m behind and 1.58 m left of Ego. |
| Trial 7708 · six clusters | [trial_7708_analysis.yaml](../results/batch8/6_cluster_s=0.5947/selected_trials/trial_7708/output/trial_7708_analysis.yaml) | Eight decision events and six BEV frames. Derived contact at 11.64 s. CuttingIn's center was 2.99 m ahead and 2.15 m left of Ego. |

An early Gemini response reversed which actor was ahead at impact. The final saved timeline entry now uses the verified pair and relative positions. Earlier timeline entries are model interpretations of the selected trial. The two archived trials returned no insurance-table share because the required case facts and applicable road rules lack verification. An isolated eligible fixture returned the catalog's 100% / 0% split. No remote saves were written.

The two final live requests used one configured Gemini key and an estimated **US$0.012940**. The earlier responses with token receipts bring the measured total to **US$0.0309925**. One earlier rejected run has no token receipt.

### Batch 8 C2 liability panel

A separate live run for Trial 7342 saved [trial_7342_analysis.yaml](../results/batch8/3_cluster_s=0.8032/selected_trials/trial_7342/output/trial_7342_analysis.yaml) with six decision events and six BEV frames. Ego began slowing at 8.20 s and was traveling about 5.6 m/s at 9.70 s. The verified replay footprints overlap at 10.697 s. At contact, the center of CuttingIn was 0.75 m behind and 2.87 m left of Ego. The split endpoint returned `no_match`. The required case facts and applicable road rules have no verified rule match.

On Batch 8, select C2 and open **Liability attribution**. **Liability split** explains why a percentage is unavailable. **Liability analysis** shows clickable contact and lead-up times, with the full generated timeline expandable below. Chromium verified both sections on the existing Payload save, the jump to 10.697 s, and all eight original medoid markers on the Replayer time bar.

This run used the configured Gemini key once. The estimate was **US$0.00574625** for 16,283 input and 1,117 output tokens. The split check made zero provider calls.

The **Liability split** section also shows the two reference bars from NLIA Item III.I.4 (PDF p. 7). Vehicle A changes lanes without safe spacing and is rear-ended by B. The table gives A/B **100/0** when A's maneuver is the sole contributing cause and **70/30** when B's speeding also contributes. These bars use the published roles A and B. Trial 7342 has no verified role assignment, so its saved split remains unassigned. The reference bars are available for the existing saved result and use zero provider calls.

## BEV integration plan

| Order | Change | Acceptance |
| --- | --- | --- |
| 1 | Build a selected-trial BEV manifest beside the trial analysis. Bind batch, run, trial, simulator recording, actor IDs, motion and map hashes, replay time, and per-image SHA-256. Resolve only manifest-listed images. | Reject wrong trial, wrong recording, unaligned clock, unknown map layer, modified bytes, and frames outside replay coverage. Distinguish unavailable imagery from insufficient geometry. |
| 2 | Reuse the per-trial pack preprocessing in `dataset_builder.py` when the exact recording and map exist. Select up to three frames around a motion change, closest approach and verified contact. Use the same coordinate convention, vehicle legend and scale. | Trial 7752 uses its own frames. Trial 7708 uses its own generated frames when inputs are available, otherwise its verified text timeline. |
| 3 | Add a bounded multimodal review input with timestamps and selected-trial image IDs. Keep trajectory measurements and legal predicates under deterministic validation. Allow visual observations to describe relative motion and appearance, and require a verified fact ID for quantitative or rule claims. | Reject unsupported lane, responsibility, geometry and intent claims. Specifically reject treating 3.44 m center-to-center distance as lateral clearance. A candidate source remains a candidate until all conditions are satisfied. |
| 4 | Compare the same model and fact bundle with and without BEV. Score actor/time correctness, the lane and impact observations, measurement units and geometry, abstention, and token usage. Then add cases with an unverified contact, incomplete map, wrong-trial BEV, and a controlled eligible rule. | Promote BEV to Dashboard only after it adds useful visual descriptions without introducing unsupported measurements or changing the share eligibility gate. |

## Earlier event-ID workflow tests

These checks predate the shared medoid prompt. Their timeline counts and BEV behavior describe that earlier implementation.

| Test | Observed result |
| --- | --- |
| Live selected-trial request for **7752** in `3_cluster_s=0.8032` | Wrote [trial_7752_analysis.yaml](../results/batch8/3_cluster_s=0.8032/selected_trials/trial_7752/output/trial_7752_analysis.yaml). Eight events include slowing at **8.10 s**, a near miss at **11.00 s**, and verified contact at **12.12 s**. No share assigned. |
| Live selected-trial request for **7708** in `6_cluster_s=0.5947` | Wrote [trial_7708_analysis.yaml](../results/batch8/6_cluster_s=0.5947/selected_trials/trial_7708/output/trial_7708_analysis.yaml). Five events include slowing at **8.20 s** and close approach at **11.10 s**. Contact remains unavailable. No share assigned. |
| Chromium on the existing Payload save | Loaded both generated reports from disk. Clicking the time-bar marker set the clock to **12.120 s** for 7752 and **11.100 s** for 7708. The explicit analysis button was present on both selections. Live generation was verified through the Dashboard API. |
| 7752 text-only and text plus three BEV frames | Both Gemini responses named Ego and CuttingIn, returned **12.12 s**, and withheld the split. The image-assisted response added a visual approach description, but misidentified the **3.4 m center gap** as lateral separation. The paired comparison used the same prompt and facts. It was an isolated experiment and did not change the Dashboard production request. |

The BEV frames came from Trial 7752’s manifest-bound simulator recording **9/1775**. The pack and nested trial trajectory hashes matched, and the clip offset was zero. The indexed frames were [8.10 s](../results/batch8/6_cluster_s=0.5947/cluster3/trial7752_medoid/processed/snapshots/trial_1775_t_08.10_ego_start_DECELERATE.jpg), [11.00 s](../results/batch8/6_cluster_s=0.5947/cluster3/trial7752_medoid/processed/snapshots/trial_1775_t_11.00_NEAR_MISS_with_CuttingIn.jpg), and [12.12 s](../results/batch8/6_cluster_s=0.5947/cluster3/trial7752_medoid/processed/snapshots/trial_1775_t_12.12_COLLISION_CuttingIn.jpg). No corresponding BEV pack was found for 7708.

One configured key, four live Gemini 3.1 Flash-Lite requests, **6,092 input tokens and 443 output tokens**. Estimated total **US$0.00218750** at the project’s configured rates. The BEV comparison used **663 input tokens** for text-only and **3,971** with three images.

Sixteen targeted Dashboard tests, 17 Analyzer tests and TypeScript passed. The isolated route test also exercised the medoid and regular-member paths, reloading saved timelines, and abstention without a verified rule. No clustering job was launched.

### Restoring earlier assessments

The plot highlight and both Replayer views use the same run-scoped saved-report lookup. Trial 11217 has a saved replay assessment and no generated timeline. It restores the derived lateral approach at **11.10 s** as **Replay evidence** and keeps contact unavailable. A generated timeline takes precedence when saved. The **Analyze again** button stays available beside the restored result. Reloading saved evidence makes no provider call.

Chromium checked the existing Payload save with the panel initially closed, then opened the restored 11217 report, switched to 7752’s generated contact marker, and confirmed that 8026 cleared the prior result. The local stub checked a rejected rerun, successful replacement, and hash-mismatch rejection.
