# Phase E — Scoped cross-scenario ODD comparison

**Status** · `complete` for the approved Case Study 2/3 scope · Updated 2026-11-10 · Commit `89cfdf9` · Phase D baseline `9b89103` · R23, R26, R27 · [Plan](1016-1020implement_plan.md#9-phase-e--odd-boundary-and-cross-scenario-comparison)

## At a glance

- **Goal** · Compare two archived cut-in populations without pretending their speed ranges form one boundary.
- **Delivered** · Read-only **Analysis → Cross-scenario**, also at `/batch/8?section=cross-scenario` and `/batch/9?section=cross-scenario`. No clustering selection is required. The API serves `case2-case3-v2` only. `v1` is a prior snapshot.
- **Verified** · 6,849 distinct trials: Batch 8 has 3,869 trials and 1,771 collisions; Batch 9 has 2,980 trials and 1,234 collisions. Speeds are 2.0000–3.9997 m/s and 7.0013–13.9999 m/s. Every pair is `not_comparable`. Chromium opened both pages and their native exports.
- **Open** · Optional laptop review. Batch 7 stays out because its archive labels `OncomingStartDelay` in metres while the XOSC uses a condition delay. Runtime AVS build and configuration remain unavailable.

## What you need to check

| Action | Expected result |
| --- | --- |
| Open Batch 8 cross-scenario | Two populations, Batch 8 counted once despite three clusterings, disjoint speeds, and `no_common_speed_support` / `duplicate_cohort` under **Run-pair details**. |
| Open the same view on Batch 9 | The same comparison. The Batch 9 native-boundary link stays on Batch 9. |
| Read the limitation text | No shared, certified, or causal boundary. AVS build/configuration is unverified. |

- [x] Archetype and canonical fields approved: Ego, Idling, CuttingIn; oncoming speed in m/s; start delay in s; boolean collision KPI.
- [x] 13 Analyzer tests, 3 Dashboard reader tests, TypeScript, and HTTP 200. A mismatched native-export digest returns HTTP 409.
- [ ] Laptop review is optional. Nine synthetic mismatches were rejected and are not enrolled as real archives.

## Cross-scenario comparison pipeline

```mermaid
flowchart TD
    Sources["Case Study 2 and 3<br/>Run exports, XOSC/XODR and native boundaries"] --> Build["build_phase_e_comparison.py"]
    Build --> Canonical["scenario_comparison<br/>Canonical roles, field units and provenance"]
    Canonical --> Cohort["Fingerprint trial cohorts<br/>Count each cohort once"]
    Canonical --> Pairs["Check compatibility and range overlap"]
    Cohort --> Package["v2 package<br/>Feature CSV, summary, manifests and hash index"]
    Pairs --> Package
    Package --> API["GET /api/scenario-comparison<br/>Verify indexed artifacts"]
    API --> UI["Cross-scenario tab<br/>Two populations, pair decisions and native links"]
```

| What we built | Inputs and processing | Why |
| --- | --- | --- |
| **Canonical comparison inputs** | The builder reads the archive definitions and existing run artifacts. It profiles oncoming speed in m/s, oncoming start delay in seconds and the boolean collision outcome, under the approved archetype. [Build script](../scripts/build_phase_e_comparison.py) · [Run manifest builder](../app/analyzer/src/scenario_comparison/manifest.py) | Matching field names alone does not establish matching units, actor roles or scenario meaning. Explicit provenance also keeps unknown runtime configuration visible. |
| **Cohort and range checks** | The summary checks compatibility, identifies repeated cohorts and evaluates numeric support overlap when comparable. Batch 8’s three clustering runs count as one population. Batch 8 and 9 have disjoint speed ranges. [Pair decision logic](../app/analyzer/src/scenario_comparison/summary.py) | Re-clustering the same trials does not add observations. Disjoint inputs give no sampled basis for a joined comparison at the same speed. Even overlap alone would establish only shared sampled ranges. |
| **Read-only comparison view** | The API serves the fixed v2 package and validates indexed hashes. The Dashboard displays each population’s coverage and links back to its own native export. [Comparison endpoint](../app/dashboard/src/app/api/scenario-comparison/route.ts) | Users can verify each archive separately and see exactly why a pair is unavailable for comparison. |

### Still to resolve

- [ ] Verify Batch 7’s delay unit from a run-bound source and obtain its native export before enrollment.
- [ ] Obtain traceable AVS build and runtime configuration if a same-system comparison is needed. An Ego record alone does not establish that identity.
- [ ] Optional laptop review of both population rows and the native boundary links.

## Appendix

Reproduce with `python3 scripts/build_phase_e_comparison.py --output results/scenario_comparisons/case2-case3-v2`. The script refuses an existing destination. `GET /api/scenario-comparison` allows only fixed paths and checks every indexed SHA-256.

| Artifact | Role |
| --- | --- |
| [comparison_index.json](../results/scenario_comparisons/case2-case3-v2/comparison_index.json) | Index of every artifact. SHA-256 `36ee55b81401c6b83d0470b7341c40a1636e8373945c04eefbd82614933f5762`. |
| [cross_scenario_summary.json](../results/scenario_comparisons/case2-case3-v2/cross_scenario_summary.json) | Four run manifests and six pair decisions. SHA-256 `8ccc2b1dcd7a5a5df701d6a78ee235de7f3e3c548f251fa6c4a6397674a626a2`. |
| [cross_scenario_features.csv](../results/scenario_comparisons/case2-case3-v2/cross_scenario_features.csv) | One row per distinct trial, with per-field status. |
| `scenario_archetype.yaml` and `members/batch*/<run>/scenario_manifest.json` | Template, roles, units, source hashes, and unavailable runtime context. |

The three Batch 8 runs are one cohort, not three samples. XOSC and XODR files for Case Study 2 and 3 are byte-identical and declare Ego, Idling, and CuttingIn. Topology, simulator/vehicle configuration, and road grade are unavailable. Lab Payload lists Ego 1 and the public service lists Ego 2 for both batches; both records are only ID, name, and timestamps, so they do not prove a shared AVS build.

Code: `app/analyzer/src/scenario_comparison/`, [build_phase_e_comparison.py](../scripts/build_phase_e_comparison.py), `api/scenario-comparison/route.ts`, and `panels/ScenarioComparison/index.tsx`. Phase F may reuse the v2 artifacts. Batch 7 enrollment needs a verified unit and its own native export.
