# Phase C — State-aware Dashboard Q&A

**Status** · `complete` · Updated 2026-11-09 · Commit `d676eec` · R13–R16, R20–R21 · [Plan](1016-1020implement_plan.md#7-phase-c--semantic-dashboard-and-mixed-initiative-qa)

**Entry** · Phase B accepted as `5043b30`.

## At a glance

- **Goal** · Answers use the current trial, actor, time, and evidence, and say when a fact is missing.
- **Delivered** · `analysis_state/v1` is built from Redux and hashed on the server. Five scopes: project evidence, interface/method, general background, analysis proposal, unsupported. Floating Conversation and Analysis → ODD Q&A share run-scoped history.
- **Verified** · Five Bun state/routing tests, local HTTP for all five scopes, and a dismissed suggestion that did not write or move the playhead. Luna answered `What does cluster 0 show?` with HTTP 200 and one retrieved source on an isolated Batch 8 copy.
- **Open** · Laptop recheck of the actor question. A live Gemini answer and paired model comparison belong to Phase F. Missing evidence returns an explicit limit, not a guess.

## What you need to check

Right-click the canvas and choose **Ask about this moment**, or use the button below the canvas. Select an actor card first for a track-specific draft. Send only after reading the draft. Play, Pause, a marker, or this menu pauses playback. Opening another save restarts at 0 s. Typing spaces in Conversation does not start playback.

| Action | Expected result |
| --- | --- |
| C0, paused at 9.70 s, CuttingIn card, `What was the selected actor doing here?` | **Project evidence**, CuttingIn, Trial 8026 source, and a limit that intent/detection is not known. No API key. |
| `Run a simulation for this trial`, then **Dismiss** | **Analysis proposal**. Playhead and selection stay put. No API key. |
| `What does cluster 0 show?` in **Auto** | Needs `gpt-6-luna · OpenAI` and the OpenAI key in page memory. Check the answer and source label. |

- [x] Switching saves drops a pinned 9.70 s actor even when both saves resolve to the same run. The next prompt sends 0 s.
- [x] Selected evidence checks the clustering fingerprint when present, plus the annotation hash. Cross-batch context is rejected.
- [ ] The three laptop rows above are optional reviews. Gemini provider-mismatch returned HTTP 400; a live Gemini answer is not verified.

## Guided Q&A pipeline

```mermaid
flowchart TD
    View["Replayer, filters and selected actors"] --> State["analysisState.ts<br/>Build analysis_state/v1"]
    Question["Conversation or Analysis ODD Q&A"] --> API["POST /api/odd-chat<br/>Validate context and calculate state hash"]
    State --> API
    API --> Scope{"guidedQa.ts<br/>Choose the question scope"}
    Scope -->|"Selected-trial evidence"| Evidence["selectedEvidence.ts<br/>Indexed annotations and evidence links"]
    Scope -->|"Interface, background or unsupported"| Local["Local answer, glossary or explicit limit"]
    Scope -->|"Analysis request"| Proposal["Preview or suggestion<br/>Phase D owns approved execution"]
    Scope -->|"Broader run question"| Model["odd_chat.py<br/>Route against archived run artifacts"]
    Evidence --> Answer["Cited answer and run-scoped conversation"]
    Local --> Answer
    Proposal --> Answer
    Model --> Answer
```

| What we built | Inputs and processing | Why |
| --- | --- | --- |
| **State-aware questions** | The UI captures run, selected trial, playhead and actor; the server validates the state against the requested run. A save change clears pinned replay context. [State schema](../app/dashboard/src/app/_shared/utils/analysisState.ts) | “What was the selected actor doing here?” has a specific referent only when the selection and timestamp travel with the question. |
| **Deterministic routing** | The scope router handles project evidence, interface/method, background, analysis proposals and unsupported requests. Indexed evidence produces keyless replies when it matches the selected trial. The route returns limits when evidence is absent. [Scope router](../app/dashboard/src/app/_shared/utils/guidedQa.ts) · [Selected evidence](../app/dashboard/src/app/api/odd-chat/selectedEvidence.ts) | Common questions should be inspectable and inexpensive. Scope prevents an evidence gap from turning into a confident claim or an unsolicited action. |
| **Optional broader analysis** | The Dashboard chat route can pass a broader run question to `odd_chat.py`, which routes against existing run briefing and artifacts. The two conversation surfaces share history keyed by batch, Ego and run. [Chat endpoint](../app/dashboard/src/app/api/odd-chat/route.ts) · [Model path](../app/llm_pipeline/python/llm_pipeline/odd_chat.py) | Shared history preserves context across panels. The provider explains retrieved evidence, while local state and source checks remain on the server. |

### Still to resolve

- [ ] Optional laptop recheck of the actor question, dismissal and broader run reply. The existing controlled Luna check and local routing checks are recorded above.
- [ ] The Gemini check for this Q&A path remains unverified. Compare providers on identical inputs in [Phase F](PhaseF.md#still-to-resolve).
- [ ] Provide indexed annotations for more non-medoid trials. Until then, selected-actor questions can return unavailable for those trials.

### Cited-share follow-up

The cited-share panel runs in Replayer. Guided Q&A continues to use existing read-only, same-trial evidence and can report gaps. A chat reply cannot publish a table share. [Shared evidence policy](LiabilityAttribution_Plan.md#10-other-phases)

## Appendix

History is keyed by batch, Ego, and run. A missing Ego resolves to ITRI. Secrets and unrelated files are excluded from the state hash. Suggestions are text only; they do not execute tools.

Files: [analysisState.ts](../app/dashboard/src/app/_shared/utils/analysisState.ts), `replayerClock.ts`, Replayer, ChatDrawer, OddQA, `api/odd-chat`, [odd_chat.py](../app/llm_pipeline/python/llm_pipeline/odd_chat.py).

```bash
cd app/dashboard && bun test src/app/_shared/utils/{analysisState,guidedQa}.test.ts && bun x tsc --noEmit
PYTHONPATH=app/llm_pipeline/python:app/analyzer/src conda run -n analyzer python -m pytest -q app/llm_pipeline/qa_checks/test_guided_odd_chat.py
```

R13/R16 are the scope router and glossary. R14 is cited project evidence. R20/R21 are semantic state and dismissible suggestions. R15 stays in Phase F. General background currently covers the ODD/TTC glossary. Non-medoid trials without indexed annotations return unavailable.
