# Phase D — Approved analysis tools

**Status** · `complete` · Lab policy accepted by the user · Commit `9b89103` · Phase C baseline `d676eec`

**Scope** · R04, R11, R17–R18 · [Plan](1016-1020implement_plan.md#6-phase-d--constrained-agent-tools)


## Current checkpoint — 2026-11-10

- **Usable in approved lab scope:** Preview and explicit one-time confirmation for marker navigation, local Markdown evidence export and single-trial collision-window analysis. Evidence queries and proposals can run without a model key; approval policies and boundaries are documented below.
- **Open:** User laptop checks remain available; playback-dependent checks should follow resolution of the Phase B regression. Shared deployment needs authenticated identity; arbitrary simulation, shell access and unapproved writes are not delivered.
- **Design basis:** [Shen et al.](https://arxiv.org/abs/2109.03506) distinguishes human interaction and view transformation. The preview, confirmation and short-lived session policy are project-specific safeguards, not requirements validated by the survey. Browser/API checks demonstrate selected flows, not a human-factors study.

## Delivered

- [x] Conversation dispatches eight server-selected tools: `describe_current_view`, `get_trial_evidence`, `summarize_selection`, `search_run_artifacts`, `propose_analysis`, `propose_navigation`, `propose_evidence_report`, and `propose_collision_window`. Navigation requires a single selected trial, paused Time mode, and an exact derived collision or conflict timestamp backed by a matching manifest and annotation hash.
- [x] Selection summary counts exported pass/fail outcomes for the supplied IDs, states when the selection is capped, and marks missing or duplicate rows unavailable. The artifact catalogue inspects only three registered exports and displays per-file SHA-256.
- [x] Trial evidence overview combines indexed actor annotations with capability and visibility summaries. Replayer and Q&A share the reader. A nested card requires byte-identical trajectories, and polygon-derived collision time requires the card's recorded source hash to match the active trajectory. Each returned card has a citation and SHA-256.
- [x] The separate assumption comparison reads only the matched Phase A capability card. It displays archived sensitivity rows when delay and braking inputs are explicitly `assumed`, with units, source and rationale. The original evidence summary and primary verdict retain their own scope.
- [x] The collision timeline groups indexed derived markers by timestamp, keeps each actor's annotation and links the hashed source. Its jump suggestion opens the existing preview flow.
- [x] The approval core signs a single-use grant bound to browser session, save revision, state, evidence, and exact target. It publishes a complete journal record atomically before returning a typed seek result. The opt-in loopback route and floating Conversation confirmation use this core.
- [x] Sixteen Dashboard tests and TypeScript passed. An HTTP check with a copy of the real Batch 8 annotations verified the exact Trial 8026 source hash for 9.70 s, refused 9.71 s, and preserved the supplied 8.00 s playhead. The temporary conversation held both turns.
- [x] The preview shows inputs, expected output, evidence limits, zero model calls, and a dismiss button. **Tool trace** shows the request ID and state hash, plus the annotation hash when the server read and verified that artifact. The trace is returned to the browser for the current turn.
- [x] Unit tests deny write-capable tool names and extra arguments, verify that a changed playhead changes the state hash, and reject a manifest symlink. Evidence reads are confined to indexed files in the run and capped at 2 MiB per file.
- [x] Eight Bun tests and Dashboard TypeScript passed. HTTP checks returned the archived Batch 8 trial 8026 citation and matched the annotation SHA-256 against file bytes. An attempted tool/path override yielded a non-executing preview, and cross-batch context returned HTTP 400.
- [x] Chromium opened the Batch 8 floating chat, displayed the preview, and dismissed it without a write request or a playhead change.
- [x] HTTP verified same-origin rejection, session-cookie binding, changed source and marker, concurrent one-use consumption, seven-day cleanup, and actual 60-second expiry. Chromium kept the playhead at 0 s after review and cancel, then moved the real paused Replayer to 9.700 s after confirmation. The browser used a mock chat-history entry to preserve the original conversation. Approval requests used the real API and archive.
- [x] A separate HTTP check verified the two keyless tools against a copy of the real Batch 8 export, including missingness, file hashes, persisted turns, and the disabled navigation response in a normal Dashboard process. Twenty-one Dashboard tests and TypeScript passed.

- [x] Chromium with the actual Batch 8 archive verified that cancel left no execution record. Confirming trial 8026 at 9.700 s drew the selected Ego pose and saved a linked browser observation. A different browser session received HTTP 403. Twenty-five targeted Bun tests and Dashboard TypeScript passed.

The saved Batch 8 conversation contains a 9.70 s actor-evidence answer and a separate local simulation preview. An earlier generic Luna answer lacked the selected actor and trial. The guided evidence response cited the indexed CuttingIn near-miss and cut-in conflict instead. See [Phase C](PhaseC.md) for the shared model selection and live Luna check.

## Dashboard checklist

- [ ] Use [the lab startup command](../README.md#option-a--development-mode-default-laptop-workflow). With only C0 trial 8026 selected and Replayer paused in **Time** mode, switch floating chat to **Auto** and ask `Jump to 9.70 s`. Expect an **Analysis proposal** with a trial citation. Choose **Review jump**, cancel once, then review again and click **Confirm jump**. The display should move to 9.700 s, remain paused, and show **Jumped to 9.700 s.** after the drawn frame is acknowledged. Try `Jump to 9.71 s` and expect no verified marker. These checks need no API key.

- [ ] On your laptop, follow the [README SSH steps](../README.md#option-a--development-mode-default-laptop-workflow) and open [Batch 8](http://127.0.0.1:13000/batch/8). Load Case Study 3, pick a trial, pause the Replayer, and ask `Propose an analysis for this trial` with the scope set to **Analysis proposal**. Verify the trial/time and **Execution disabled**. Select **Dismiss preview** and verify the playhead stays in place.
- [ ] Ask `What was the selected actor doing here?` on the C0 medoid with its playhead at 9.70 s. Open **Tool trace** and inspect the artifact fingerprint alongside the trial citation.
- [ ] In **Auto**, ask `Summarize selected trials` and `List run artifacts`. Inspect pass/fail/unavailable counts and the three registered export statuses. Open **Tool trace** to verify the file hashes. Both questions need no API key.
- [ ] In the Batch 8 `6_cluster_s=0.5947` run, select medoid trial 12152 and ask `Summarize trial evidence`. Expect a derived 14.64 s collision, unavailable detection and braking data, and `insufficient_data`. This query needs neither a playhead position nor a key.
- [ ] On the same trial in **Auto**, click **Compare trial assumptions** below that answer or send it as a question. Expect four labelled illustrative stopping-distance estimates from 0.4778 to 1.7947 m. Open the capability citation for the input sources and rationale, or **Tool trace** for the card hash. This also needs no key.
- [ ] On the same trial, ask `Show collision timeline` or `列出碰撞時序`. Expect CuttingIn's near-miss annotation at 9.7 s and both actors' collision annotations grouped at 14.64 s. With one trial selected and Replayer paused in **Time**, choose **Jump to 9.7 s** to open a preview. The playhead changes only through the existing explicit confirmation.

## Approved execution scope

The archived demo and uploaded saves are input sources. Agent previews bind to the validated run and state hash. The approval record also binds the exact target and is stored outside chat history. Changing save or run invalidates an approval tied to the previous state.

The marker preview now rejects an indexed clustering fingerprint mismatch before resolving annotation evidence. The same check applies to the selected-evidence reader used by Phase C.

Repository review found no active Dashboard user-auth middleware. The [first executable design](1016-1020implement_plan.md#first-executable-slice--replayer-marker-navigation) scopes approval to one initiating browser session on the explicitly enabled lab Dashboard. Shared deployment needs an authenticated identity boundary before execution is enabled.

- [x] User approved a single Replayer seek from the initiating lab browser, with fresh click confirmation, 60-second one-use approval, zero model calls, and seven-day local audit retention.
- [x] Server requires an enabled loopback Dashboard and a matching browser origin and HttpOnly session cookie. It revalidates the exact marker and evidence before review and confirmation. The UI reads live Dashboard state again before applying the typed pause and seek result.
- [x] The audit journal defaults to `results/.agent-audit/replayer/`. Confirm requests prune expired records that belong to this journal. Cleanup is request-driven, so an idle or stopped service prunes on its next confirmation. The journal stores separate immutable `approval_consumed` and `browser_seek_observed` records linked by approval ID. The browser reports the selected Ego pose at the requested seek revision. The server validates the session, save revision, target, and acknowledgement window. This is browser-reported playback evidence.
- [x] Simulation, filter edits, generic report requests and other analysis-job requests show a keyless preview and require separate authorization, including when the user selects **Project evidence**.
- [x] User approved one local Markdown evidence download per fresh confirmation. The lab-only report grants are browser-bound, one-use, valid for 60 seconds and cost zero model calls. Report approvals and source/output hashes are kept in a separate seven-day journal. Cleanup runs on later confirmation requests.
- [x] The report API test on archived trial 12152 verified its derived 14.64 s collision, `insufficient_data`, unavailable selected trial evidence, and matching SHA-256. Stale source bytes, changed selection or save revision, wrong origin, a different browser, grant reuse, and expiry after a real 60-second wait were refused. The test also verified pruning of an eight-day-old record.
- [x] Chromium tested archived trial 8026. Cancel produced no download or audit entry. A second review and confirmation used the real API, generated one audit entry, and downloaded Markdown matching the approved SHA-256. Chat history alone was stubbed to preserve the archive conversation.
- [ ] Use the lab startup command, open Batch 8 and select C0 medoid trial 8026. Ask `Export evidence report` in floating Conversation with **Auto** selected. Choose **Review evidence report**, cancel once, and verify no download. Review again, click **Confirm download**, and open the Markdown. Expect Trial 8026, source SHA-256 and explicit evidence gaps.
- [x] User approved the local collision-window job. The preview binds one indexed trial and exact derived marker. A same-browser confirmation grants one local calculation with 60-second expiry and zero model calls. The result and approval share one atomic local record in `results/.agent-audit/collision-window/`. The lookup remains available for seven days, and later confirmations prune old files.
- [x] The API tested Trial 12152 at 14.64 s. It returned two collision labels at the same instant and Ego coverage of 1.46 s with 2.54 s unknown. It rejected wrong origin, changed source bytes and save revision, replay, expiry after 60 seconds, altered result bytes, and access from another browser. It pruned an eight-day-old record. Chromium tested Trial 8026 cancellation, confirmation, result display, and retaining the job ID in the active tab. The 29-test Dashboard suite and TypeScript passed.
- [ ] On Trial 12152, ask `Analyze collision window at 14.64 s` in **Auto**. Expect **Preview · Analyze collision window**, `12.640–16.640 s`, and a verified annotation citation. On an enabled lab Dashboard, choose **Review collision-window analysis → Confirm analysis**. Expand Ego to see the clipped intervals and gaps. Asking for 14.65 s should return no verified marker. [Method and limits](1016-1020implement_plan.md#first-analysis-job--collision-window)
- [x] Shared route verification denies cross-origin requests, unknown fields, oversized bodies, cross-action approval reuse, stale source bytes, concurrent reuse, and access from another browser. It verifies disabled-by-default deployment and a 429 response on the 25th approval request in one minute.
- [x] Isolate non-ITRI Ego results across Q&A, artifact citations and approval. An HTTP test used two fixture runs with the same batch, run label, trial and timestamp. Each returned its own annotations and history. A missing Ego returned 404, a mismatched request/state returned 400, and an approval issued for one Ego was refused for the other. An omitted Ego continues to resolve ITRI.
- [x] Chromium right-clicked the actual Batch 8 ITRI pane, paused the Replayer, opened Conversation with the Ego label, and sent matching request and state identities. The test captured the browser request and stubbed the chat response to preserve the archive history.
- [x] Manual boundary export uses the selected Ego's tree, clustering and trial population. The Dashboard API test wrote the boundary, all-trials file and kNN snapshot in separate same-label Ego directories. The Q&A summary and citation read the named Ego, and the citation SHA-256 matched its export. Missing or mismatched Ego writes were rejected.
- [ ] When an indexed non-ITRI archive is available in the Dashboard, right-click its Replayer pane and choose **Ask about this moment**. Check the Ego label in Conversation and verify the citation points to that same Ego.

| File | Change |
| --- | --- |
| `app/dashboard/src/app/api/odd-chat/agentPreview.ts` and `agentPreview.test.ts` | Added preview tool contracts, trace, and regression tests. |
| `app/dashboard/src/app/api/odd-chat/agentEvidence.ts` | Added a bounded selection summary and fixed artifact catalogue. |
| `app/dashboard/src/app/api/_lib/trialEvidenceFiles.ts` | Shared the capability and visibility file identity check between Replayer and Q&A. |
| `app/dashboard/src/app/api/odd-chat/selectedEvidence.ts` | Added the timestamp-grouped collision timeline and a separate sensitivity view with assumption provenance checks. |
| `app/dashboard/src/app/api/_lib/replayerApproval.ts`, `labApproval.ts` and `replayerApproval.test.ts` | Added the signed-grant policy and atomic local journal with failure and concurrency tests. Shared the local grant and publication code with the report. |
| `app/dashboard/src/app/api/_lib/phaseDApproval.integration.test.ts` | Added a repeatable integration test of the three executable routes against isolated files and journals. |
| `app/dashboard/src/app/api/evidence-report/route.ts`, `odd-chat/evidenceReport.ts`, and `OddQA/EvidenceReportConfirmation.tsx` | Added bounded report generation, source-fingerprint revalidation, explicit confirmation, and Markdown browser download. |
| `app/dashboard/src/app/api/collision-window/route.ts`, `odd-chat/collisionWindow.ts`, and `OddQA/CollisionWindowConfirmation.tsx` | Added the interval-union calculation, explicit approval, session-bound result lookup and expandable per-actor coverage. |
| `app/dashboard/src/app/api/replayer-navigation/route.ts` and `OddQA/NavigationConfirmation.tsx` | Added opt-in same-origin review and confirmation, local retention, and the live Replayer seek handoff. |
| `app/dashboard/src/app/api/odd-chat/route.ts` and `selectedEvidence.ts` | Connected server-side dispatch to validated state, restricted evidence reads, and returned the verified artifact hash. |
| `app/dashboard/src/app/batch/[id]/analyze/panels/OddQA/index.tsx` | Added the preview, dismissal, and expandable tool trace. |
| `app/dashboard/src/app/_shared/utils/analysisState.ts`, `api/_lib/resultsBatchDir.ts` and Dashboard readers | Added Ego to the request and history key, resolved exact Ego run directories and carried the identity through citations, approval and drawn-frame checks. |
| `app/llm_pipeline/python/llm_pipeline/odd_briefing.py` | Named Ego briefings now include batch and Ego identity. The QA regression checks the generated metadata. |
| `plan1016-1020/1016-1020implement_plan.md` | Recorded the current Phase D policy gate. |

R04/R11/R17 have read-only dispatch and bounded previews. R18 has visible parameters, provenance, cancellation, and explicit approval for the first lab-only seek. The remaining tool and job scopes stay open. The existing Analyze tab and CLI use the prior contract.

Isolated HTTP verification used the real archived trial 12152. The overview and its capability citation agreed. Changing the copied archive trajectory withheld the card in both Q&A and Replayer while leaving indexed annotations available.

An isolated Dashboard API check on a copy of the same archive returned all four sensitivity rows with zero model calls. The downloaded capability citation matched the trace SHA-256. The evidence summary retained `insufficient_data`. The regression test withholds the sensitivity view after a changed trajectory or an assumption relabelled as `recorded`.

A subsequent isolated API test returned the same timeline in English and Traditional Chinese, opened the annotation citation, matched its archived SHA-256, and verified that the suggested jump returns a preview. The regression suite now passes 26 tests and Dashboard TypeScript.

The CLI regenerated the three boundary artifacts in a temporary copy of Batch 7 ITRILatest using the archived Case Study 1 ZIP. At kNN=10 the export considered 3,033 trials and returned 717 collision-boundary and 717 cluster-boundary trials. The snapshot bytes matched the main export. The original archive was used as input. The Dashboard API writer replaces individual JSON files atomically. The three-file export is not a single filesystem transaction.

- [ ] In a disposable lab run with both Ego results available, open **Filtering**, choose **ITRILatest** for boundary export, and click **Export ODD boundary**. Verify that the success message identifies the chosen Ego and check `odd/output`, `odd/input` and `odd/snapshots` under that Ego's run. Browser acceptance of the named-Ego selector is separate from the verified API and CLI flows.

## Exit decision

- [x] The user approved the complete lab policy. Executable actions are exact Replayer seek, local Markdown evidence download and one-trial collision-window analysis. Every action requires a fresh same-browser click and a one-use 60-second approval. The action uses zero model calls. The execution audit and retained job results have seven-day local retention. Each approval POST is capped at 16 KiB. Each Dashboard process accepts up to 24 requests per minute per browser and action, with a separate new-session bucket per action. An action must reach its publication check within five seconds. These are lab-process controls. Shared deployment requires an authenticated identity boundary.
- [x] Verified the Phase D commit candidate from a clean baseline with 31 Dashboard tests, 19 Analyzer/Pipeline tests and a TypeScript check. The candidate excludes local Dashboard settings, the unrelated workspace edit, and the Phase E/F records. The read-only cross-scenario tool is assigned to Phase E because it requires canonical artifacts.

Run checks from `app/dashboard`: `bun test src/app/_shared/utils/{analysisState,guidedQa,replayerClock,savedAnalysisArchive}.test.ts src/app/api/odd-chat/{agentPreview,collisionWindow}.test.ts src/app/api/_lib/{clusteringSnapshot,replayerApproval,phaseDApproval.integration}.test.ts` and `bun x tsc --noEmit`.
