# Phase C — State-aware Dashboard Q&A

**Status** · `complete` · Updated 2026-11-09

**Scope** · R13–R16, R20–R21 · [Plan](1016-1020implement_plan.md#7-phase-c--semantic-dashboard-and-mixed-initiative-qa)

## At a glance

- **Goal** · Answer questions about the user's current Dashboard state with traceable evidence, clear limits, and dismissible suggestions.
- **Entry gate** · Phase B accepted on 2026-11-09 and committed as `5043b30`.
- **First implementation** · Build and test `analysis_state/v1` from the existing Redux selection, view, filters, and Replayer time. Validate the state server-side, hash it canonically, and ground five answer scopes in the existing ODD chat route.
- **Delivered in the first increment** · Floating Q&A sends the selected trial IDs, filter result count, playback mode/time, and a clicked actor track when its trial is still selected. The route validates run identity and fields, hashes the normalized state, and passes the context to the existing Python prompt. The response shows the last context sent. The Analyze-tab and CLI paths still accept requests without context.
- **Delivered in the second increment** · Five answer scopes with an Auto/explicit selector, a visualization glossary, view grouping/metric/heatmap state, and a scope badge. The selected-trial answer verifies the manifest hash and actor/time before returning derived annotations and a source link. Suggestions fill the input or dismiss locally. Other evidence questions use the existing model path.
- **Remaining limits** · General background covers the ODD/TTC glossary. Non-medoid cases without indexed annotations return unavailable in the local selected-actor answer. The live smoke used synthetic input with the floating chat's existing Gemini provider. Provider comparison belongs to Phase F.
- **Handoff** · Read Phase A status fields and Phase B annotations by stable trial/actor/time identity. Use deterministic evidence when the optional actor narrative is absent. Keep the legacy medoid readers during the planned dual-read migration.

## What you need to check

- [ ] In laptop Chrome, use the [README SSH steps](../README.md#option-a--development-mode-default-laptop-workflow) and open [Batch 8](http://127.0.0.1:13000/batch/8). Load Case Study 3, select C0, pause at 9.70 s, and open CuttingIn's card. In the floating chat ask `What was the selected actor doing here?`. Expect **Project evidence**, CuttingIn, a trial 8026 source link, and an explicit limitation about intent/detection.
- [ ] Ask `Run a simulation for this trial`, then click **Dismiss**. Expect **Analysis proposal** and the same playhead and selection. These two checks need no API key.
- [ ] With a configured key, ask a broader run question such as `What does cluster 0 show?`. Verify the model's answer and retrieved-source labels. These three laptop checks are optional reviews under the current handoff rule.

## Verified and open

- [x] Five Bun tests passed for canonical state and scope routing. Dashboard TypeScript passed.
- [x] Local HTTP checks passed for all five scopes, the archived source link, and unavailable evidence for an unmatched trial. Cross-batch context was rejected.
- [x] Chromium verified the floating chat proposal badge and dismissed a suggestion without sending a write request or changing the playhead.
- [x] A live Gemini smoke on a synthetic briefing returned an answer and the `index` source label. The Python retrieval regression test also passed, verifying context in both model calls, the retrieved trial citation, and the original question in history.
- [x] Handoff on 2026-11-09 under §16.1. Required tests passed and no material Phase C decision remains. Local answers are session-local. The existing model path still persists conversation history.

## Appendix

| Baseline or gate | Planned check |
| --- | --- |
| Redux, `/api/odd-chat`, and `odd_chat.py` | Same visible state gives the same hash. Secrets, stale selections, and unrelated data are excluded. |
| Answer scope and citations | Evaluate project evidence, interface/method, general background, analysis proposal, and unsupported requests. Include missing data and prompt injection. |
| Phase boundary | Suggestions return text only. No tool execution, job creation, provider migration, or retirement of legacy artifacts under this entry plan. |
| Regression commands | From `app/dashboard`, run `bun test src/app/_shared/utils/{analysisState,guidedQa}.test.ts` and `bun x tsc --noEmit`. From the repository root, run `PYTHONPATH=app/llm_pipeline/python:app/analyzer/src conda run -n analyzer python -m pytest -q app/llm_pipeline/qa_checks/test_guided_odd_chat.py`. |
| First increment files | Dashboard `analysisState.ts`, `replayerClock.ts`, Replayer, ChatDrawer, OddQA, and `api/odd-chat`. Python `cli.py` and `odd_chat.py` accept optional view context. |
| Requirement trace | R13/R16 use the scope router and glossary. R14 uses cited project evidence and missing-data responses. R20/R21 use semantic state and dismissible, non-executing suggestions. R15's model comparison continues in Phase F. |
