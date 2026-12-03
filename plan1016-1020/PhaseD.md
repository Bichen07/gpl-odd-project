# Phase D — Approved analysis tools

**Status** · `complete` · Lab policy accepted · Commit `9b89103` · Phase C baseline `d676eec` · R04, R11, R17–R18 · [Plan](1016-1020implement_plan.md#6-phase-d--constrained-engineering-agent)

## At a glance

- **Goal** · The assistant can preview a bounded action. Only a fresh confirm click runs it.
- **Delivered** · Eight server-selected tools: `describe_current_view`, `get_trial_evidence`, `summarize_selection`, `search_run_artifacts`, `propose_analysis`, `propose_navigation`, `propose_evidence_report`, `propose_collision_window`.
- **Executable after confirm** · Exact paused Replayer seek, one local Markdown evidence download, and one-trial collision-window analysis. Each uses zero model calls.
- **Open** · Laptop checks below. Shared deployment still needs an authenticated user. Simulation, shell, arbitrary files, and remote writes are outside this scope.

## What you need to check

Start with the [lab approval command](../README.md#option-a--development-mode-default-laptop-workflow), then open [Batch 8](http://127.0.0.1:13000/batch/8). Open **Saves → Payload saves → lab_casestudy3-3.zip**, choose `3_cluster_s=0.8032`, select only C0 Trial 8026, and pause in **Time** mode.

| Ask | Expected result |
| --- | --- |
| `Jump to 9.70 s` | **Review jump**. Cancel leaves the clock. Confirm moves it to **9.700 s** and stays paused. `Jump to 9.71 s` has no verified marker. |
| `Propose an analysis for this trial` | **Execution disabled**. **Dismiss preview** does not move the playhead. |
| `Export evidence report` / `Analyze collision window at 9.70 s` | Each needs its own review and confirm. The report includes gaps and source SHA-256. The window shows covered and unknown motion. |

- [x] Policy accepted. Clean candidate: 31 Dashboard tests, 19 Analyzer/Pipeline tests, TypeScript. Cancel left no execution record. Another browser session received HTTP 403.
- [ ] Trial 12152’s Phase D confirmation path still needs a browser check. [Phase B verified the six-cluster selection](PhaseB.md#six-cluster-collision-check). Expect derived 14.64 s collision, `insufficient_data`, four assumed stopping distances 0.4778–1.7947 m, and a 12.640–16.640 s window with Ego coverage 1.46 s and 2.54 s unknown.
- [ ] Named-Ego **Export ODD boundary** in Filtering is an optional browser check. CLI/API export for Batch 7 ITRILatest used 3,033 trials and returned 717 collision-boundary and 717 cluster-boundary trials.

## Approved tool pipeline

```mermaid
flowchart TD
    Ask["Phase C question and validated Dashboard state"] --> Select["odd-chat/route.ts<br/>Select a bounded tool on the server"]
    Select -->|"Read or summarize"| Read["Indexed evidence and source trace"]
    Select -->|"Propose an action"| Review["Review exact target in the Dashboard"]
    Review -->|"Cancel or dismiss"| Stop["Keep current Dashboard state"]
    Review -->|"Confirm"| Check{"Approval endpoint<br/>Session, expiry, revision and evidence"}
    Check -->|"Invalid, stale or already used"| Reject["Reject and leave state alone"]
    Check -->|"Valid and unused"| Execute["Seek, Markdown export or collision window"]
    Execute --> Audit["Local audit record and visible result"]
```

| What we built | Inputs and processing | Why |
| --- | --- | --- |
| **Server-selected reads and previews** | The chat route chooses from the tool catalogue using validated state and question scope. Evidence readers are limited to indexed artifacts. Previews identify the requested action and exact target. [Tool routing](../app/dashboard/src/app/api/odd-chat/route.ts) · [Evidence reader](../app/dashboard/src/app/api/odd-chat/agentEvidence.ts) | A conversation can suggest a check while the user retains control of any action. |
| **Separate review and confirmation** | The lab endpoints bind an approval to the same browser session, save revision, state, evidence and target. The user can cancel. A valid approval is single-use and expires after 60 seconds. [Approval policy](../app/dashboard/src/app/api/_lib/labApproval.ts) · [Navigation policy](../app/dashboard/src/app/api/_lib/replayerApproval.ts) | A preview can become stale when the user changes trial or save. Tying execution to the exact reviewed request prevents it from applying to a new context. |
| **Three deterministic outputs** | The endpoints authorize an exact paused seek, prepare a Markdown evidence download or return one collision window. Execution uses zero provider calls. The local journal records the authorization or result. [Seek](../app/dashboard/src/app/api/replayer-navigation/route.ts) · [Report](../app/dashboard/src/app/api/evidence-report/route.ts) · [Window](../app/dashboard/src/app/api/collision-window/route.ts) | Each output has one clear effect and an evidence trail the user can inspect. |

### Still to resolve

- [ ] Repeat the optional laptop confirmation and dismissal checks, including the Trial 12152 tool path.
- [ ] Add authenticated user identity before considering a shared deployment. The accepted policy is scoped to the lab browser session.

### Cited-share follow-up

The cited-share panel keeps the existing annotation IDs used by approved actions. New assessment timestamps require their own review before becoming agent targets. The insurance-table share remains a Replayer action. [Share scope](LiabilityAttribution_Plan.md#10-other-phases)

## Appendix

Navigation requires one selected trial, paused Time mode, and an exact derived timestamp whose manifest and annotation hashes match. Evidence reads stay inside the indexed run and are capped at 2 MiB per file. A changed trajectory withholds the capability card. Relabelling an assumption as `recorded` withholds the sensitivity view. Previews bind to browser session, save revision, state, evidence, and exact target. Changing save or run invalidates the approval.

| Control | Value |
| --- | --- |
| Confirmation | Same browser, one use, 60 seconds |
| Model calls on an approved action | 0 |
| Audit retention | 7 days, under `results/.agent-audit/{replayer,evidence-report,collision-window}/` |
| Approval POST | 16 KiB |
| Rate | 24 requests per minute per browser and action |
| Publication | 5 seconds to the publication check |

Journals: `results/.agent-audit/`. Tool trace shows the request ID, state hash, and annotation hash when that file was read. Keyless questions include `Summarize selected trials`, `List run artifacts`, `Summarize trial evidence`, and `Compare trial assumptions`.

```bash
cd app/dashboard
bun x tsc --noEmit
bun test src/app/_shared/utils/{analysisState,guidedQa,replayerClock,savedAnalysisArchive}.test.ts \
  src/app/api/odd-chat/{agentPreview,collisionWindow}.test.ts \
  src/app/api/_lib/{clusteringSnapshot,replayerApproval,phaseDApproval.integration}.test.ts
```
