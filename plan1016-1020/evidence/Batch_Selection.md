# Which recordings can support the thesis?

17 December 2026 · Local, read-only audit · [Implementation stages](../Implementation_Plan.md) · [Scenario feasibility](../research/Scenario_Feasibility.md) · [Timing and geometry](./Batch8_Audit.md)

**Decision for review.** Develop on Batch 8. Reserve unseen groups from Batch 9 for an opposing-traffic test of measured claims. Retain Batch 7 as a source-mismatch test until an independent match succeeds. These three decisions can change separately. The analysis uses the local [case-study mirror](../../data/paper_casestudies/manifest.json), not a current Payload census.

## 1. The actual denominator depends on the question

The following counts use ITRI only. “Both” requires a trial ID in the analysis and selected motion archive plus a locally available candidate CSV. “Accepted” requires the existing Dashboard geometry check. Collision KPI counts are recorded labels, independent of this check.

| Dashboard batch and selected run | Analysis trials (positive KPI) | Snapshot IDs | Motion IDs matching analysis | Both | Accepted (positive KPI) |
|---|---:|---:|---:|---:|---:|
| 7 · Case 1 · 4 clusters, 0.4804 | 3,982 (1,712) | 3,982 | 88 | 75 | 0 (0) |
| 8 · Case 3 · 3 clusters, 0.8032 | 3,869 (1,771) | 3,000 | 3,000 | 3,000 | 3,000 (1,361) |
| 9 · Case 2 · 4 clusters, 0.7482 | 2,980 (1,234) | 2,979 | 2,979 | 2,783 | 2,008 (844) |

There were **5,008 accepted trial records** across the two usable ITRI cohorts. This count does not establish independent samples, complete event annotations, verified collision outcomes or a matched controller. Screen dimensions, source identity, clock coverage and the specific evidence needed for a claim before sampling. Group duplicate recordings and related trials before splitting. Retain failure counts in the thesis flow diagram.

- **Batch 7.** The two local trajectory ZIPs have different ZIP hashes but their uncompressed JSON has identical SHA-256. Each contains 3,000 records with Ego and Oncoming. Only 88 IDs overlap ITRI. Thirteen lack a candidate CSV on disk. All remaining 75 failed actor-name matching. The four saved ITRI medoids (7746, 2743, 2637 and 2492) are absent from these motion keys. The alternate ITRILatest analysis contains 3,033 trials and overlaps 2,851 motion IDs. Under the current resolver none of those has a local candidate CSV. This does not identify the owner of the ZIP. Do not switch controller labels to recover sample size.
- **Batch 8.** The 3,000 snapshot keys equal the motion keys. Another 869 analysis records lack motion in that ZIP. They remain in the appropriate archive denominator, outside the matched motion cohort. All six development examples passed the pose and dimension check.
- **Batch 9.** Trial 9708 is absent from both the selected snapshot and the motion ZIP. Another 196 motion IDs lack a candidate CSV on disk. Of the remaining 2,783, 775 failed the pose/time check. The accepted 2,008 use 2,008 distinct CSV paths. Of the four medoids, 10144, 10709 and 10230 passed. Trial 9072 failed alignment. Treat these inspected examples as development material.

**Selection bias.** The accepted Batch 9 set has 844 positive KPIs out of 2,008. The 972 excluded records have 390 out of 972. That comparison alone cannot demonstrate comparable difficulty or missingness at random. Report inclusion by parameter region, outcome and source availability. Keep unverified cases for explicit uncertainty tasks with a separate denominator.

## 2. Are they actually different scenarios?

The [case manifest](../../data/paper_casestudies/manifest.json), embedded trial catalog, local XML and measured trajectories answer different questions. The first two identify an intended scenario. The XML declares a possible configuration. The motion shows an observed encounter. Only run-linked records can establish which commands fired.

| Batch | Catalog scenario and OpenSCENARIO reference | Other tracks in motion ZIP | Median absolute heading difference at minimum sampled center distance |
|---|---|---|---:|
| 7 | Scenario 7, HCT exit with crossing traffic from right, file 12 | Oncoming | 45.53° across 3,000 ZIP records, controller association unresolved |
| 8 | Scenario 4, overtake with cut-in from left, file 5 | Parking, CuttingIn | 18.38° across 3,000 ZIP records |
| 9 | Scenario 3, overtake parking with opposing traffic, file 8 | Parking, Opposite | 177.91° across 2,979 ZIP records |

For each complete motion ZIP, pair Ego with the named moving counterpart by frame index. Skip null pairs. Select the first sample minimizing Euclidean center distance and wrap the absolute yaw difference to 0–180°. The ranges were 0.19–44.92° for Batch 8 and 170.34–179.99° for Batch 9. This supplies a geometric reason for a same-direction versus opposing-traffic challenge independent of vehicle names. The heading comparison uses the **whole motion ZIP**, including unmatched records. It does not establish lane ownership, an actual pass, an avoidance strategy or legal responsibility. Do not use these observed ranges to define the labels later scored against them.

**Correction to earlier comparisons.** The [Case 2 XML](../../data/paper_casestudies/case2/scenario3.xosc) and [Case 3 XML](../../data/paper_casestudies/case3/scenario3.xosc) are byte-identical and declare Ego, Idling and CuttingIn. The [existing archetype registry](../../app/analyzer/src/scenario_comparison/archetypes.py) records this local pairing. It cannot reconcile the Case 2 catalog and Opposite motion. The three mirrored XODRs also have identical bytes. Meanwhile [dataset configuration](../../app/analyzer/src/dataset_config.py) points dataset2 to a different map variant. Keep the earlier hash and parameter results as historical observations. Do not treat them as proof that one executed script produced both encounters or that performance differences isolate parameter shift. Require a matched scenario and map for trigger, lane and rule claims.

## 3. Why trial ID and filename are insufficient

The archived dashboard request batch, embedded row batch and local recording number are different namespaces. ITRI rows for dashboard batches 7, 8 and 9 report embedded batch values 7, 9 and 7 respectively. Among existing CSV candidates, 1,693 paths occur in both Case 1 and Case 2 lookups. Within Case 2, 775 candidate paths each occur twice. For example, 8135 and 9856 both resolve to `esmini_7_1969.csv`. Only 9856 passed the geometry check. Never fix this by taking the first hit or dropping a filename suffix.

**Specific engineering dependency.** The Dashboard [archive registry](../../app/dashboard/src/app/api/trial-assessment/archiveIdentity.ts) lists Case 1. The Python [trial-index loader](../../app/analyzer/src/archived_trial_motion.py) accepts JSON members named `sc1_please-1.json` or `trajectories.json`. Case 1 contains `sc1_new.json`. For this audit I read the sole JSON member directly and then used the existing row resolver. Even with that read limitation bypassed for inspection, all 75 available matches failed. Adding a filename alone would not establish valid Batch 7 motion.

**Recovery order if a third family is required.** Recover the exact ITRI motion export and recording manifest for the selected save. Verify actor names or independently documented aliases, trajectory poses, clock, footprint, controller version and initial configuration. Check the same evidence separately for ITRILatest. If no consistent pairing exists, request a source export or approve one controlled local crossing case. A failed match is a valid source uncertainty example. It cannot support a claim about actual collision geometry.

## 4. Reproduction and limits

1. Use [archiveIdentity.ts](../../app/dashboard/src/app/api/trial-assessment/archiveIdentity.ts) and the [mirror inventory](../../data/paper_casestudies/INVENTORY.json) to identify the three `casestudy*.zip` files and motion ZIPs 270, 249 and 259 respectively. Read each analysis JSON's `ITRI.trials` keys and collision metric value. Compare with `clustering/selectedClusteringResult.json` → `data` in each listed run and with `rawTrajectories.json` keys. Analyze ITRILatest separately.
2. For each trial call `recording_source(row, trial_id, _csv_sidecar())`. Check existence in `simulation/ros/.cache/scenario_search/records`. Count repeated path assignments before any exclusions. The local `trial_csv_index_map.json` SHA-256 was `6da6aa1b9159799cad32a35c00c2f11c800a18a07936b633840958d2b864a155`.
3. For every available intersection, build each actor's arrays of time, x, y and yaw from paired time and pose entries, skipping null poses as in `load_actors`. Call [inspectEsminiCsv](../../app/dashboard/src/app/api/trial-assessment/evidence.ts) on the candidate file and arrays. Count by returned status and reason. This was an in-memory Python 3 and Bun 1.2.22 check using the existing functions. It did not issue API requests, change software, save new analyses or run a simulator.
4. The reader requires source names for the supplied tracks, centered pose references, consistent positive dimensions and a matching source pose for each replay sample within 0.001 s, 0.05 m and 0.02 rad. It does not prove completeness of the supplied actor list, XML identity, the applied road map, dynamic signal history or a controller decision. No new contact classification was calculated.

For version control, the SHA-256 prefixes were `ea8b4035a67a` for the Python resolver, `d2bf012f71d1` for the TypeScript evidence reader and `975ec3b0ac90` for both uncompressed Case 1 motion files. The Case 2 and 3 scenario XML prefix was `d684b0916d0e`. The mirrored maps had prefix `4bbabd369b5c`, while `results/map/hct_6_no_930.xodr` had `869aeed2b9d7`. These counts describe this working tree. Recompute after any archive, sidecar or reader change.
