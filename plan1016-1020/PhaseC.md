# Phase C — State-aware Dashboard Q&A

**Status** · `complete` · Updated 2026-11-09

**Scope** · R13–R16, R20–R21 · [Plan](1016-1020implement_plan.md#7-phase-c--semantic-dashboard-and-mixed-initiative-qa)


## Current checkpoint — 2026-11-10

- **Usable:** Shared run-scoped conversation; questions can use the selected trial, actor and playhead, show evidence and limitations, or propose a next step. Replayer's context action makes the entry point discoverable. Model and provider selection share page-memory settings.
- **Open:** Recheck the actor question and conversation on the user's laptop after the Replayer regression is resolved. A live Gemini answer and paired model evaluation are not yet verified. No evidence means an explicit limit, not a guessed answer.
- **Design basis:** [Shen et al.](https://arxiv.org/abs/2109.03506) separates interaction, dialogue management and presentation; [Eviza](https://www.tableau.com/research/publications/eviza-natural-language-interface-visual-analysis) studies contextual natural-language questions over an existing visualization. Our state contract is an adaptation; Eviza-style ambiguity widgets and measured usability are not claimed.

## At a glance

- **Goal** · Answer questions about the user's current Dashboard state with traceable evidence, clear limits, and dismissible suggestions.
- **Entry gate** · Phase B accepted on 2026-11-09 and committed as `5043b30`.
- **First implementation** · Build and test `analysis_state/v1` from the existing Redux selection, view, filters, and Replayer time. Validate the state server-side, hash it canonically, and ground five answer scopes in the existing ODD chat route.
- **Run identity** · The context includes the selected Ego. Conversation history is scoped by batch, Ego and run. Older requests without an Ego resolve to ITRI. See the [Phase D isolation tests](PhaseD.md#approved-execution-scope).
- **Delivered in the first increment** · Floating Q&A sends the selected trial IDs, filter result count, playback mode/time, and a clicked actor track when its trial is still selected. The route validates run identity and fields, hashes the normalized state, and passes the context to the existing Python prompt. The response shows the last context sent. The Analyze-tab and CLI paths still accept requests without context.
- **Delivered in the second increment** · Five answer scopes with an Auto/explicit selector, a visualization glossary, view grouping/metric/heatmap state, and a scope badge. The selected-trial answer verifies the manifest hash and actor/time before returning derived annotations and a source link. Suggestions fill the input or dismiss locally. Other evidence questions use the existing model path.
- **Remaining limits** · General background covers the ODD/TTC glossary. Non-medoid cases without indexed annotations return unavailable in the local selected-actor answer. The original Gemini smoke used synthetic input. A later live Dashboard API check used an isolated copy of the Batch 8 archive. Luna answered `What does cluster 0 show?` with HTTP 200 and one retrieved source. A mismatched OpenAI-format key with Gemini received HTTP 400 with provider-specific guidance. A live Gemini response and comparative evaluation were outside this check.
- **Handoff** · Read Phase A status fields and Phase B annotations by stable trial/actor/time identity. Use deterministic evidence when the optional actor narrative is absent. Keep the legacy medoid readers during the planned dual-read migration.

## What you need to check

**Replayer shortcut** · Right-click the replay canvas and choose **Ask about this moment**, or use the button below the canvas. The floating Conversation opens with an editable draft and a context chip. Select an actor card first for a track-specific question. The shortcut captures the playhead and uses the current trial and actor selection. Review the draft and click **Send**. Both Conversation and Analysis → ODD Q&A read the same run and conversation history, including local answers. Earlier answers that existed only in the floating window are unavailable after that window was closed or refreshed.

**Playback** · In Time mode, use **Play** or **Pause** directly below the canvas. Dragging the timeline, clicking a marker, or opening the Replayer question menu pauses playback. The question shortcut captures the current shared clock. Opening another save restarts at 0 s, paused. Typing spaces in Conversation leaves playback alone.

- [ ] In laptop Chrome, use the [README SSH steps](../README.md#option-a--development-mode-default-laptop-workflow) and open [Batch 8](http://127.0.0.1:13000/batch/8). Load Case Study 3, select C0, pause at 9.70 s, and open CuttingIn's card. In the floating chat ask `What was the selected actor doing here?`. Expect **Project evidence**, CuttingIn, a trial 8026 source link, and an explicit limitation about intent/detection.
- [ ] Ask `Run a simulation for this trial`, then click **Dismiss**. Expect **Analysis proposal** and the same playhead and selection. These two checks need no API key.
- [ ] In floating Conversation, click **Model and API key**, select a model, and enter the key for its displayed provider. For Luna, choose `gpt-6-luna · OpenAI` and enter the OpenAI API key. Ask `What does cluster 0 show?` in **Auto** and check the answer and source label. The floating chat and Analysis → Model setup share the selected model and separate provider keys in memory on this Dashboard page. These three laptop checks are optional reviews under the current handoff rule.

## Verified and open

- [x] Switching a save invalidates the pinned Replayer context even if both saves resolve to the same run. Chromium verified that the 9.70 s chip disappears, and a new prompt sends 0 s with no stale actor. When a save is loaded, floating Conversation follows the verified selected run.

- [x] Selected-evidence Q&A now checks the run's published clustering fingerprint, when present, in addition to its annotation hash. Legacy local evidence retains the annotation verification path.

- [x] The Case Study 3 walkthrough now starts from **Saves → Case Study 3 · Archived demo**. Replayer uses the same selected run for evidence and Q&A. Conversation history remains stored separately from both save sources.

- [x] Five Bun tests passed for canonical state and scope routing. Dashboard TypeScript passed.
- [x] Local HTTP checks passed for all five scopes, the archived source link, and unavailable evidence for an unmatched trial. Cross-batch context was rejected.
- [x] Chromium verified the floating chat proposal badge and dismissed a suggestion without sending a write request or changing the playhead.
- [x] A live Gemini smoke on a synthetic briefing returned an answer and the `index` source label. The Python retrieval regression test also passed, verifying context in both model calls, the retrieved trial citation, and the original question in history.
- [x] Handoff on 2026-11-09 under §16.1. Required tests passed and no material Phase C decision remains. A follow-up update stores local answers and their context in the same conversation history used by model answers.

## Appendix

| Baseline or gate | Planned check |
| --- | --- |
| Redux, `/api/odd-chat`, and `odd_chat.py` | Same visible state gives the same hash. Secrets, stale selections, and unrelated data are excluded. |
| Answer scope and citations | Evaluate project evidence, interface/method, general background, analysis proposal, and unsupported requests. Include missing data and prompt injection. |
| Phase boundary | Suggestions return text only. No tool execution, job creation, provider migration, or retirement of legacy artifacts under this entry plan. |
| Regression commands | From `app/dashboard`, run `bun test src/app/_shared/utils/{analysisState,guidedQa}.test.ts` and `bun x tsc --noEmit`. From the repository root, run `PYTHONPATH=app/llm_pipeline/python:app/analyzer/src conda run -n analyzer python -m pytest -q app/llm_pipeline/qa_checks/test_guided_odd_chat.py`. |
| First increment files | Dashboard `analysisState.ts`, `replayerClock.ts`, Replayer, ChatDrawer, OddQA, and `api/odd-chat`. Python `cli.py` and `odd_chat.py` accept optional view context. |
| Requirement trace | R13/R16 use the scope router and glossary. R14 uses cited project evidence and missing-data responses. R20/R21 use semantic state and dismissible, non-executing suggestions. R15's model comparison continues in Phase F. |
