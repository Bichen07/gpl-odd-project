# Phase E — Scoped cross-scenario ODD comparison

**Status** · `complete` for the approved Case Study 2/3 scope · Updated 2026-11-10 · Phase D baseline `9b89103`

**Resume point** · The local producer, hash-validating read-only API, and a Cross-scenario Dashboard tab are implemented. Unit/type checks and a live route invocation pass. Chromium verified both Batch 8 and Batch 9 through the Analysis tab. The compatibility review exercised synthetic mismatches without enrolling unapproved archives. The [handoff](1110progress.md#phase-e-resume-order) records source fingerprints, the archive map-name discrepancy, and remaining deliverables.


## Current checkpoint — 2026-11-10

- **Usable:** Approved Case Study 2/3 view presents two distinct populations, deduplicates three Batch 8 clusterings, shows their sampled ranges and links each native boundary. Browser and hash checks covered Batch 8/9.
- **Open:** The user can review both native links on the laptop. Batch 7's delay unit and per-run AVS software/configuration identity are unresolved. Batch 8/9 speed ranges do not overlap; no combined, certified or higher-dimensional AVS boundary has been established.
- **Design basis:** [Tableau Pulse insights](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) is a product example of concise generated insights with further exploration; the panel adapts the idea of overview followed by expandable run details. [Shen et al.](https://arxiv.org/abs/2109.03506) motivates separating representation and interaction. Neither source proves our compatibility rules or that this layout is optimal; clarity and accessibility need task-based review.

## Implementation and verification

### Dashboard follow-up and AVS provenance

- The direct Dashboard entry is `/batch/8?section=cross-scenario` or `/batch/9?section=cross-scenario`. It works without a selected clustering. The approved comparison uses archived trial inputs/outcomes, verified run manifests and native boundary exports. Medoid prose, parameter-pair analysis and cluster summaries are optional.
- The panel shows the combined-boundary decision first, followed by one row per distinct population. Expand **Run-pair details** to see the six run-level checks and their links. **Open native boundary JSON** opens the specific run and verifies the source SHA-256.
- The Case Study 2 and 3 archives each use the ITRI label and archived Ego ID 1 across all 2,980 and 3,869 trials respectively. The lab Payload service also lists Ego 1 for both batches. The public Payload service lists Ego 2 for both batches. Both Ego records have the name ITRI and only ID, name and timestamps. The two deployments use distinct ID namespaces. Each deployment also assigns different sessions to Batches 8 and 9. These facts establish a shared label or reference within each archive or service. They leave runtime AVS build and configuration unavailable.
- The panel does not automatically authenticate AVS identity against Payload. A future AVS-specific combined boundary must require a run-bound software or container digest and configuration digest, with vehicle and sensor setup and simulator provenance where applicable. Unknown or unequal identity blocks pooling. Higher-dimensional estimation also needs an aligned outcome and features with joint trial coverage. Separate speed ranges across the same two axes do not add a dimension.
- Chromium verified Batch 8 and 9 through the direct entry without a selected clustering. Both showed the AVS limitation, kept six pair decisions collapsed, and exposed three duplicate-cohort and three no-common-speed-support decisions on expansion. Each population’s native export returned its own batch and matched the indexed SHA-256. Dashboard TypeScript passed.

- [x] Keep native scenario spaces intact and add an explicit feature-alignment contract.
- [x] Resolve comparison members by Analyzer manifest identity, native parameter schema, and input hashes. Treat archive and Payload save filenames as display metadata. Report incompatible or incomplete source coverage before aggregating.
- [x] Shared prerequisite verified: ODD export and split analysis reject changed or missing indexed clustering inputs. The local producer, hash-validating read API, and Dashboard UI are implemented.
- [x] Read-only input audit: the three Batch 8 ODD exports each contain the same 3,869 trial IDs, parameter values and collision outcomes. They are alternative clusterings of one cohort, so they cannot count as independent samples. The Batch 9 export contains 2,980 distinct trial IDs. Both cohorts use `OncomingSpeed`, `OncomingStartDelay`, and a boolean collision KPI. Matching names and KPI metadata establish a candidate comparison, pending scenario-role, unit and sampling-range verification.
- [x] Read-only scenario and coverage audit: the paper archive maps Batch 8 to Case Study 3 and Batch 9 to Case Study 2. Their XOSC files are byte-identical and declare Ego, Idling and CuttingIn. Their XODR files are also byte-identical. Both analysis archives label speed in m/s and start delay in seconds. The export trial IDs match their respective archive cohorts. Sampled speed ranges are about **2–4 m/s** for Batch 8 and **7–14 m/s** for Batch 9, so there is no shared speed support. Use these runs for native coverage and cohort descriptions. Any comparison requiring shared speed support must return an explicit non-comparability reason.
- [x] Full source join and output generation: all four registered run exports matched the analysis archive row-by-row for trial IDs, parameter names/units/values, and boolean collision outcome. The three Batch 8 clusterings collapse to one cohort; Batch 9 is a separate cohort. Generated files and indexed hashes are recorded below.
- [ ] Case Study 1 / Batch 7 has a different XOSC and nine declared scenario objects. Its archive labels `OncomingStartDelay` in metres although the XOSC uses it in a `Condition.delay` attribute. Resolve that unit conflict and produce a verified native export before aligning it. These available archives do not yet validate the original two-versus-four-dimensional scenario example.
- [ ] If two configurations share a rounded silhouette name, use the canonical run and the explicit CLI variant path as distinct members. Verify the clustering snapshot SHA-256 where indexed. A variant has no automatic Dashboard picker entry. Recomputed medoid or CSV mappings must remain attached to their own run manifest.
- [x] Synthetic pair fixtures reject different archetypes, actor counts and roles, native dimensions and units, collision KPI semantics, missing metadata and coverage, and incomplete populations. The real-archive enrollment still requires an approved identity.
- [x] Test the non-comparable real archives and duplicate-cohort behavior with visible provenance in generated data; unit tests cover validation and reason codes. Chromium rendered all six decisions on both batch pages.

## User acceptance

- [ ] In the laptop browser, open Batch 8, select a clustering, open **Analysis → Cross-scenario**, and verify two populations, the repeated Batch 8 cohort count, disjoint speed ranges, pair reasons and a working native-boundary link.
- [ ] Open Batch 9 and verify the same comparison appears, while the Batch 9 native boundary link opens Batch 9's own export.
- [ ] Confirm the panel says `not_comparable`/`no_common_speed_support` and makes no shared-boundary or causal claim.

## Delivered local artifacts

The generator writes to a new directory and refuses to overwrite an existing output. Current schema/provenance output is [indexed here](../results/scenario_comparisons/case2-case3-v2/comparison_index.json); the index stores a SHA-256 for every artifact. The earlier `v1` output is retained as a prior snapshot; the API serves `v2` only.

| Artifact | Purpose |
| --- | --- |
| [Archetype](../results/scenario_comparisons/case2-case3-v2/scenario_archetype.yaml) | Versioned Case Study 2/3 cut-in template, actor roles, units, KPI identity and comparison limits. |
| [Feature table](../results/scenario_comparisons/case2-case3-v2/cross_scenario_features.csv) | One row per distinct archived trial with batch, cohort hash, canonical inputs, collision result and per-field `recorded` status. Duplicate Batch 8 clusterings are not repeated. |
| [Comparison summary](../results/scenario_comparisons/case2-case3-v2/cross_scenario_summary.json) | Four run manifests and all six pair decisions, including duplicate-cohort and no-common-speed-support reasons. |
| `members/batch*/<run>/scenario_manifest.json` | Per-run source hashes, actor roles, native units, cohort, population, sampled ranges and unavailable runtime context. |

Current output has **6,849 distinct archived trials**: **3,869** in Batch 8 (1,771 collisions) and **2,980** in Batch 9 (1,234 collisions). Batch 8 speed is 2.0000–3.9997 m/s; Batch 9 is 7.0013–13.9999 m/s. Their observed speed ranges do not overlap. The Batch 8 runs share a cohort hash and are alternative clusterings, not three independent samples. The summary therefore retains separate native spaces and labels every pair `not_comparable`; it makes no shared-boundary or causal-effect claim. Runtime map, simulator/vehicle configuration and road topology remain unavailable.

The current `v2` comparison summary SHA-256 is `8ccc2b1dcd7a5a5df701d6a78ee235de7f3e3c548f251fa6c4a6397674a626a2`; the `v2` index SHA-256 is `36ee55b81401c6b83d0470b7341c40a1636e8373945c04eefbd82614933f5762`.

## Implementation evidence

| File or output | Change and reason |
| --- | --- |
| `app/analyzer/src/scenario_comparison/{archetypes,canonical_features,manifest,summary}.py` | Added the pinned archetype, strict trial-level archive/export validation, source/provenance manifests, cohort deduplication and explicit pairwise comparability reasons. |
| `app/analyzer/src/tests/test_scenario_comparison.py` | Added validation and pair-decision tests. |
| `scripts/build_phase_e_comparison.py` | Added a repeatable local output generator. It builds in a staging directory and refuses to overwrite an existing destination. |
| `app/dashboard/src/app/api/_lib/scenarioComparison.ts` and `.test.ts` | Added a fixed-path, read-only artifact reader. It validates exact allow-listed files, symlink/path safety, SHA-256 values, and output schemas before returning data. |
| `app/dashboard/src/app/api/odd-boundary-export/route.ts` | Added optional SHA-256 verification for native evidence links. Requests with a matching digest return the original bytes. A changed export returns 409. |
| `app/dashboard/src/app/api/scenario-comparison/route.ts` | Added a GET-only Dashboard API route. No arbitrary path, write operation, or model call is exposed. |
| `app/dashboard/src/app/batch/[id]/analyze/panels/ScenarioComparison/index.tsx`, `AnalyzeClient.tsx`, `constants.ts` | Added the Cross-scenario tab with distinct-cohort coverage, pair decisions, limitations, and links to each native boundary export. |
| `results/scenario_comparisons/case2-case3-v2/` | Current generated evidence output. The results tree is git-ignored; reproduce it from the generator and archived inputs. `v1` remains as an earlier output snapshot. |

| Verification | Command or evidence | Outcome |
| --- | --- | --- |
| Unit tests | `PYTHONPATH=app/analyzer/src conda run -n analyzer python -m pytest -q app/analyzer/src/tests/test_scenario_comparison.py` | **13 passed.** System Python lacked pytest; Analyzer conda environment is the verified runtime. |
| Full source join and generation | `python3 scripts/build_phase_e_comparison.py --output results/scenario_comparisons/case2-case3-v2` | Completed from existing archives. The new version makes field status explicit; prior output was not overwritten. |
| Reproducibility and artifact integrity | Temporary rebuild compared against the existing output; recomputed every indexed SHA-256. | All **7** files matched; rebuild index was byte-identical; two unique cohorts. Canonical inputs and outcomes include explicit statuses and provenance. |
| Dashboard typecheck and reader tests | `cd app/dashboard && bun x tsc --noEmit && bun test src/app/api/_lib/scenarioComparison.test.ts` | TypeScript passed; **3 tests passed**, covering tamper, symlink, path-bearing index, and schema rejection. |
| HTTP route | Temporary Next.js server on `127.0.0.1:3400`; GET `/api/scenario-comparison`. | HTTP **200** on `v2`; schema `scenario-comparison-index/v1`, two cohorts, six pair decisions, and `recorded` field status returned. Server stopped after check. |
| Browser and source links | Playwright with the installed Chromium binary and a temporary Next.js server. Opened Batch 8 (`k=3&s=0.8032`) and Batch 9 (`k=4&s=0.7482`), then clicked **Cross-scenario**. | Both pages rendered six pair decisions and the exploratory scope label. Both population links opened the correct native export in a separate tab. On each page, all four run links returned the expected batch and folder with exact indexed SHA-256 bytes. Each rejected a mismatched SHA-256 with HTTP 409. |
| Output integrity | Recomputed all indexed hashes; checked summary and canonical CSV population | All **7** indexed files match; **6,849** distinct trials, four manifests, six pair decisions. |
| Whitespace | `git diff --check` | Passed for tracked modifications. |
| Laptop browser UI | Not yet opened in user's SSH browser session | Pending user-visible verification of Batch 8/9 panel and native export links. |

## Known limits

- [x] This first taxonomy/feature set is fixed to the approved Case Study 2/3 cut-in template. Native boundaries retain their exploratory scope.
- [ ] Case Study 1 / Batch 7 remains separate while the archived delay unit conflict is unresolved. No held-out archetype is claimed as validated.
- [ ] Optional laptop review remains available. Chromium verified the supported Dashboard workflow. Case Study 1 remains a separate archive pending unit evidence.

## Proposed entry decision

- [x] Approved the first archetype for the verified Case Study 2/3 template with Ego, Idling and CuttingIn. Register the exact XOSC and XODR fingerprints and declared roles. Record topology as unknown until map evidence supports it. Keep Case Study 1 as a separate native template while its conflicting delay units are investigated.
- [x] Approved the first canonical fields: oncoming speed in m/s, oncoming start delay in s, the exported boolean collision outcome with KPI identity, and population and coverage metadata. No common speed support means no matched-region aggregate or native-boundary comparison between Batch 8 and Batch 9. Show their separate native coverage and the reason. Use alternative Batch 8 clusterings to verify duplicate-cohort handling.

## Exit evidence

| Requirement | Verified result |
| --- | --- |
| R23 | The panel labels boundaries exploratory, shows native kNN and links each run to its Dashboard and digest-checked native JSON. |
| R26 | The approved archetype aligns units, roles and the collision KPI. Nine synthetic mismatch cases withhold shared ranges. Real Batch 8/9 evidence reports separate cohorts and non-overlapping speed coverage. |
| R27 | The local versioned CSV, manifests, summary and index rebuild byte for byte. Phase F can reuse those artifacts in its fixed evaluation and demo. |

The user approved the taxonomy and canonical fields for this comparison. The browser and compatibility checks satisfy the Phase E gate under §16. Batch 7 enrollment and validation against a real template with additional actors require verified source evidence. The synthetic mismatches cover rejection behavior only.
