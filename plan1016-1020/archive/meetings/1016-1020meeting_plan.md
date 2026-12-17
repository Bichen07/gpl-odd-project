# Integrated Implementation Plan: Evidence-Grounded Human–AI Visual Analytics for Autonomous-Driving Safety

> Historical planning snapshot. [1016-1020implement_plan.md](1016-1020implement_plan.md) is the current delivery plan, including the latest phase status and acceptance rules.

**Scope:** This is one integrated plan for the 16 and 20 October 2026 meeting goals. It replaces the previous split between a “1016 plan” and a “1020 extension.” The system is an engineering decision-support and research-demonstration platform. It does not issue legal liability findings, vehicle certification, or universal safety guarantees.

> **Implementation status — 26 October 2026:** Phase A code was implemented and committed as `7909da0` (`Implement Phase A capability evidence pipeline`). This does not close every Phase-A acceptance condition: the full Payload/PostgreSQL integration suite is pending because the local `postgres` service was unavailable. The user's uncommitted Dashboard `.env` and `ScrollWorkspace.tsx` changes were excluded. Phase B–F have not started.

> **Detailed R01–R27 implementation index:** [1016-1020implement_plan.md](1016-1020implement_plan.md) specifies the artifact schemas, Dashboard layout/behaviour, LLM evidence bundle and prompt contract, tool boundaries, method comparisons, file-level changes, and acceptance evidence used by this plan.

## 0. Evidence audit: current system, gaps, and planning boundary

This section is based on a code inspection on 26 October 2026, not on intended design. “Existing” means an implementation was found. “Partial” means the implementation supports only part of the required claim. “New” means there is no implementation in the inspected paths.

| Capability | Status | Evidence found in the current project | Planning consequence |
| --- | --- | --- | --- |
| Per-frame ego and other-vehicle kinematics | **Existing** | Observations.ts records time, ego speed/acceleration and agent TTC, position, yaw, yaw rate, dimensions, distance, and relative velocity/acceleration fields. | Reuse as recorded evidence for R01–R03 and R05–R10; do not duplicate trajectories. |
| Trial event schema and persistence | **Implemented; database integration pending** | Events now include an observation relationship, source, and time status. The sampler records a collision only from a positive current-observation timestamp, links it to the ordered `/observations/bulk` response, deduplicates it, and PATCHes the trial. | Treat sampler events as recorded only after the Payload/PostgreSQL integration test passes; otherwise Analyzer uses its labelled polygon-derived fallback. |
| Behavior/context artifacts | **Existing** | Analyzer dataset generation writes action.yaml, descriptions, trajectory/context artifacts, and conflict-centred windows. | Extend the vocabulary and provenance; do not replace the existing action/context pipeline. |
| Replayer explanation | **Partial** | replayerCaption.ts and the Replayer render a selected cluster/trial caption and time-aligned timeline. The current model is one caption box per cluster window, not a label beside each actor. | Add actor-local labels and actor/cause links for R02; retain the current cluster caption as a complementary summary. |
| Parameter-space and ODD-boundary export | **Existing, exploratory** | The odd-boundary-export API persists kNN boundary trials, edges, selected KPI, and all-trial parameter rows; it explicitly documents the distance metric. | Use it as a native-space exploratory artifact for R23, not as a certified ODD boundary. |
| ODD Q&A with bounded artifact retrieval | **Existing, narrow** | odd_chat.py uses a closed request list for run briefing, medoid, pair, trial, summary, and BEV artifacts; it emits citations and limits history. | Preserve this allow-list pattern, then add a typed scope router and the broader approved tools required by R13–R21. |
| General agent tools / approvals / audit trail | **New** | No generic semantic-state contract, approval endpoint, or tool audit record was found in the inspected Dashboard and pipeline paths. | Add the constrained tool layer; do not expose shell, arbitrary file, browser, or dashboard-write access to the model. |
| Capability card and avoidability calculation | **Implemented, deliberately conservative** | Analyzer now writes `processed/capability.yaml`, validates status/unit/provenance and prohibited claims, resolves collision-event precedence, and exposes a read-only card endpoint. Synthetic fixtures cover all four engineering verdict labels. | Real trials remain `insufficient_data` unless perception and physical-capability provenance are actually recorded; an LLM may not upgrade this result. |
| Cross-scenario semantic alignment | **New** | Current boundary export preserves one run’s parameter space, but no scenario-archetype manifest or canonical cross-scenario feature layer was found. | Keep native spaces separate and add explicit alignment artifacts for R26. |
| GPT-6 Luna default support | **Existing, needs production hardening** | llm_factory.py defaults to gpt-6-luna and routes generic gpt names to ChatOpenAI; Dashboard ODD chat also defaults to Luna. | Do not repeat model migration work. Add server-side credential handling, structured output/tool calling, budget controls, and regression evaluation. |

### 0.1 Verified limitations that must remain visible to users

1. A first sensor-detection time is **not** currently recorded. Phase A reports it as `unavailable`; it intentionally does **not** use first-in-range as a proxy.
2. The new event-persistence path rejects zero timestamps and observation-order mismatches. Its full database integration remains unverified until the Payload/PostgreSQL suite can run.
3. A model-generated responsibility statement is an engineering hypothesis. The system must never issue a legal-fault, certification, or safety-guarantee conclusion.
4. A visual or kNN boundary from one parameter space is not automatically comparable with another scenario that has a different actor count or dimensions.

### 0.2 Planned implementation boundary

The first research prototype will use deterministic code for measurements, collision-event resolution, capability calculations, and evidence provenance. The LLM will classify intent, select from registered tools, explain cited results, and suggest next steps. It will not calculate a verdict from prose alone or gain unrestricted computer control.

### 0.3 Phase A delivery record and remaining gate

**Delivered in commit `7909da0`:**

- truthful, observation-linked collision-event capture in `scenario_sampler.py`, plus a pure event-record helper and tests;
- Payload `Trial.events` provenance fields, `capabilitySnapshot`, `analysisArtifacts`, and regenerated Payload TypeScript types;
- a conservative per-trial configuration manifest that hashes versioned RSS, Pacifica, and catalog files but labels their runtime binding `unavailable` when the run did not record it;
- Analyzer capability schema, source resolver, deterministic card generation, description summary, read-only card retrieval, and `capability.yaml` artifact path;
- meeting-record update, source/schema/analysis tests, and Payload schema-contract test.

**Passed verification:** 27 Analyzer/sampler tests; Payload TypeScript `tsc --noEmit`; targeted Payload Phase-A schema test; generated Payload types.

**Unclosed Phase-A gate:** `bun run test:int` cannot complete while the required PostgreSQL host `postgres` is unavailable (`getaddrinfo EAI_AGAIN`). The targeted schema test passes, but the unrun database-backed test must not be reported as passed. Before Phase B, start the project database and rerun the full Payload integration suite with a real trial/observation/event round trip.

**Additional closeout gaps found after implementation:** the Payload schema has `analysisArtifacts.capabilityCardPath` and `analysisArtifacts.capabilityCardSha256`, but Analyzer does not yet PATCH these generated metadata values back to Payload. The generated card currently carries `trial_id` and build time but not recorded batch/scenario-archetype metadata. These are Phase-A completion tasks, not Phase-B work.

## 1. Product outcome

The finished system supports one continuous workflow:

1. An analyst explores collision and near-boundary trials in the Heatmap, Parameter Space, Projection Space, and Replayer.
2. The Replayer explains what each vehicle is doing at the current time.
3. A deterministic capability analysis produces an avoidability/responsibility hypothesis with all assumptions and sources visible.
4. A conversational assistant answers questions from the current analysis state, cites evidence, explains uncertainty, and proposes useful next steps.
5. The assistant can use narrowly defined analysis tools after the user approves any state-changing or costly action.
6. The system compares scenario families through semantic alignment without pretending that differently dimensioned parameter spaces are the same ODD boundary.

The core design rule is:

> Deterministic data and physics produce facts; the LLM interprets, explains, routes questions, and plans approved tool use.

---

## 2. Feasibility decision

### Feasible now

- Per-agent behavior labels and interactions already exist in `action.yaml`.
- Collision, near-miss, TTC, trajectory, map/lane, and kinematic analysis are already available in Analyzer artifacts.
- The Dashboard already has Replayer, filtering, lasso selection, parameter/projection views, and selected-trial chat attachments.
- The LLM pipeline already persists run artifacts and conversations.
- Payload already stores trial parameters, KPI values, the raw esmini `.dat`, and per-frame observations.

### Feasible after explicit data and API work

- Capability-aware avoidability and responsibility hypotheses.
- Mixed-initiative Q&A with evidence-linked suggestions.
- General Q&A with reliable “out of scope” handling.
- Approved tool use for summaries, comparisons, navigation proposals, and queued analysis jobs.
- Cross-scenario comparison by scenario archetype and canonical features.
- Voice interaction built on the same verified text workflow.

### Not a valid claim for this project

- “The AI can determine legal fault.”
- “The visualization is a certified ODD boundary.”
- “A single brake figure proves the ADS is safe.”
- “The model understands the dashboard only by looking at screenshots.”
- “Different scenario parameter spaces can be combined without a semantic alignment method.”

---

## 3. Verified data inventory and gaps

### 3.1 Data currently saved by Payload

| Evidence | Current location | Available for analysis? | Notes |
| --- | --- | --- | --- |
| Batch, ego, sampled parameters | `Trial.parameters` | Yes | Stored per trial. |
| KPI value and pass/fail | `Trial.testObjectives.criticalityMetrics` | Yes | Includes values such as collision/TTC when configured by the scenario. |
| Raw simulator recording | `Trial.esminiDat` | Yes | The original `.dat` can be converted/rebuilt into trajectory data. |
| Ego trajectory | `Observation`: position, yaw, road/lane/junction, speed, acceleration, yaw rate, speed/steer commands | Yes | Per-frame data is sufficient to derive observed longitudinal behavior. |
| Other-agent trajectory | `Observation.agents`: position, yaw, road/lane/junction, speed, acceleration, yaw rate, dimensions, relative quantities | Yes | Includes TTC/RSS-related values when emitted by the sampler. |
| Collision partner/event schema | `Trial.events` | Schema exists; persistence is incomplete | See critical gap below. |
| Vehicle dimensions | Observation agent fields; catalog/config files | Partly | Agent dimensions can be per frame; ego dimensions also come from vehicle configuration/catalog files. |

### 3.2 Critical gaps found in the current implementation

1. **Implemented, pending database integration:** `Trial.events` now contains an observation relationship, source, and time status. The sampler checks the ordered bulk-observation response before it PATCHes events back to the trial.
2. **Implemented:** collision callbacks no longer create a recorded event with `time: 0` or `esminiSeconds: 0`; a missing/zero timestamp is rejected instead of fabricated.
3. **Implemented conservatively:** new trials include a versioned manifest of RSS, Pacifica, and VehicleCatalog source hashes. It does not claim which runtime binding or physical capability a historical trial used when that binding was not recorded.
4. **Still unavailable:** Payload does not store an actual sensor-detection time. Phase A deliberately reports perception as unavailable rather than using a first-in-range proxy.
5. **Still unavailable:** map grade/slope, friction, right-of-way, end-to-end sensing/decision/actuation delay, and a human-response benchmark are not guaranteed per trial.

### 3.3 Data-status policy for every capability result

Every field in the capability card must use exactly one status:

| Status | Meaning | UI wording |
| --- | --- | --- |
| `recorded` | Directly stored by the current trial/run. | “Recorded from trial observation …” |
| `derived` | Deterministically computed from recorded data. | “Derived from speed samples …” |
| `configured` | Read from a versioned simulator/controller/catalog configuration. | “Configured in RSS ego dynamics …” |
| `assumed` | A documented fallback chosen for demonstration because no measured value exists. | “Assumed for this replay; replace when calibrated data is available.” |
| `unavailable` | Required information is absent. | “Result is insufficient for this component.” |

The UI must never visually hide an `assumed` or `unavailable` status.

---

## 4. Capability and responsibility model

### 4.1 Required capability card

For each trial, write `capability.yaml` beside `action.yaml`. The card must include:

- trial ID, batch, scenario archetype, artifact version, and build time. **Current status:** `trial_id` and build time are generated; batch/archetype propagation remains a Phase-A closeout item and must be unavailable until recorded;
- every input with value, unit, status, source path/API record, and source hash/version;
- ego and intruder dimensions, speed, acceleration, relative gap, TTC, lane/road context, and collision time;
- perception instant and its method (`sensor_event` or `unavailable`). The current implementation intentionally does not use `lane_offset` or `first_in_range` as a perception proxy;
- response delay, brake build, tested braking limits, lateral limits, in-lane geometry result, and road-grade applicability;
- replay trace summaries for every tested limit;
- verdict, explanatory reason codes, uncertainty, and prohibited claims.

### 4.2 Capability sources and demonstrator assumptions

| Capability | Preferred source | Fallback for demonstration | Required label |
| --- | --- | --- | --- |
| Ego observed speed/acceleration/yaw | Payload observations or esmini CSV | Not needed if trajectory exists | recorded/derived |
| Ego brake cap | Versioned `simulation/ros/src/rss/data/parameters.yaml` and explicitly selected catalog vehicle | Synthetic-fixture sensitivity only; no real-trial fallback | configured or unavailable |
| Ego comfort deceleration | `sdc/vehicle-configuration/pacifica-1/parameters.yaml` | Display only; never use as emergency brake | configured |
| Lateral limit/geometry | Pacifica configuration and map/lane geometry | Mark unavailable when lane geometry is missing | configured/unavailable |
| Collision partner and contact time | Valid Payload event, esmini event, or analyzer collision resolver | Derive from CSV/ground-truth KPI; label method | recorded/derived |
| Sensor detection | Sensor-model event/log | No real-trial fallback | recorded/unavailable |
| Friction/grade | Scenario/map/environment artifact | No real-trial fallback | recorded/unavailable |

The first implementation should demonstrate that the system handles both complete and incomplete data honestly. It may analyze a case with assumptions, but it must show the assumptions and support replacing them with calibrated values later.

### 4.3 Allowed result labels

- `unavoidable_under_stated_assumptions`
- `may_be_system_issue`
- `depends_on_capability_limit`
- `insufficient_data`

The word “responsibility” is limited to an engineering hypothesis, for example: “The entering vehicle may be the primary cause under the recorded/assumed conditions.” Legal fault and certification pass/fail are prohibited strings in generated answers.

---

## 5. Target architecture

```text
Dashboard view + user question / voice transcript
                 |
                 v
    analysis_state.json + scope router
                 |
        +--------+---------+
        |                  |
 unsupported           supported / needs tool
        |                  |
        v                  v
 scope explanation   constrained tool planner
                           |
                  user confirmation gate
                           |
                           v
  capability / selection / archetype / run-artifact tools
                           |
                           v
     evidence bundle + deterministic checks + provenance
                           |
                           v
 LLM explanation + suggested next questions + audit event
```

The model never receives shell access, raw database access, or unrestricted browser/computer control. The application owns authentication, tool authorization, execution timeout, rate/cost limits, and confirmation state.

---

## 6. File-by-file implementation plan

### 6.1 Payload and simulation data capture

| File / folder | Change |
| --- | --- |
| `app/payload/src/collections/Trials.ts` | Add a `capabilitySnapshot` group: schema version, simulator/config hashes, values/status/source for longitudinal/lateral/sensing/road assumptions, and a link or JSON summary for the generated capability card. Add an `analysisArtifacts` group for current card/version and provenance. Keep this compact; do not duplicate per-frame data. |
| `app/payload/src/collections/Observations.ts` | Keep current kinematics. Add sensor detection fields only if the simulator can emit them; do not fabricate a detection column. Add an observation schema migration/test if fields are introduced. |
| `app/payload/src/payload-types.ts` | Regenerate after Payload schema changes; do not hand-edit generated types. |
| `simulation/ros/src/scenario_search/src/scenario_search/scenario_sampler.py` | Record collision timestamp from `current_observation`; set real `time`, `esminiSeconds`, and observation index. Re-enable or replace the event PATCH only after the trial exists. Include event source/method. |
| `simulation/ros/src/scenario_search/src/scenario_search/single_parameterized_scenario_search.py` | On trial creation, persist a capability snapshot manifest or enqueue an idempotent post-trial update. Include event references once observation IDs exist. |
| `simulation/ros/src/rss/data/parameters.yaml` | Treat as a versioned configured source; do not modify it for a demonstration. The snapshot records its hash and selected values. |
| `sdc/vehicle-configuration/pacifica-1/parameters.yaml` | Treat as a versioned geometry/controller source; do not use its comfort deceleration as emergency braking. |
| `simulation/ros/src/scenario/data/resources/xosc/Catalogs/Vehicles/VehicleCatalog.xosc` | Resolve the actual selected vehicle, rather than reading the first catalog entry. Record catalog performance limits and source hash. |
| `app/payload/tests/` | Add API tests for valid event persistence, capability snapshot validation, and protection against missing required provenance fields. |

### 6.2 Deterministic Analyzer artifacts

| New or changed file | Responsibility |
| --- | --- |
| `app/analyzer/src/capability_sources.py` **new** | Read and hash RSS, Pacifica, catalog, map, Payload trial, and trajectory sources; return normalized values with status/source metadata. |
| `app/analyzer/src/capability_analysis.py` **new** | Consume only validated, provenance-bearing inputs; emit a conservative capability card and deterministic engineering verdict. It must not use a first-in-range perception proxy, guessed response delay, or default braking/lateral limit for a real trial. Synthetic fixtures may supply labelled test inputs only. |
| `app/analyzer/src/capability_schema.py` **new** | Typed card schema and validation; rejects unitless or provenance-free capability values. |
| `app/analyzer/config/capability_assumptions.yaml` **new** | Version-controlled policy and any explicitly approved demonstrator assumptions. The current file prohibits physical defaults/proxies: absent sensing, response, friction, grade, geometry, or run-linked capability stays `unavailable`. A future assumption requires a source, applicability conditions, visible `assumed` status, and sensitivity result before it can be used. |
| `app/analyzer/src/dataset_builder.py` | Build `processed/capability.yaml` immediately after `action.yaml`; add it to context/artifact manifests. |
| `app/analyzer/src/collision_vehicle.py` | Prefer a valid persisted event, otherwise preserve its existing CSV/KPI resolution path and record which source won. |
| `app/analyzer/src/description.py` | Render a concise, non-legal capability/avoidability sentence only from the card. |
| `app/analyzer/src/controller.py` | Add read-only endpoints for a trial capability card and an archetype comparison; add an approved-job endpoint only after Phase 4. |
| `tests/test_capability_sources.py` **new** | Test source precedence, hashes, unknown/missing values, and fallback labeling. |
| `tests/test_capability_analysis.py` **new** | Synthetic late cut-in, early-visible cut-in, 8.2/10.0 disagreement, missing lanes, and no-brake cases. |
| `tests/test_payload_event_persistence.py` **new** | Test nonzero collision time, trial event linkage, and event/trajectory consistency. |

### 6.3 LLM pipeline and agent tools

| New or changed file | Responsibility |
| --- | --- |
| `app/llm_pipeline/python/llm_pipeline/llm_factory.py` | Add the selected OpenAI model IDs through a generic `is_openai_model()` branch, rather than limiting support to `gpt-4*`/`gpt-5*`. Keep provider keys server-side. |
| `app/llm_pipeline/python/llm_pipeline/agent_schemas.py` **new** | Pydantic/JSON schemas for question classification, scope status, citations, tool calls, analysis plans, approvals, and response cards. |
| `app/llm_pipeline/python/llm_pipeline/agent_tools.py` **new** | Implement the allow-listed read-only tools below. No shell, arbitrary URL, or arbitrary file-path tool is permitted. |
| `app/llm_pipeline/python/llm_pipeline/agent_router.py` **new** | Route questions: interface guidance, data-grounded, general background, analysis request, unsupported. Build an evidence bundle from the semantic state. |
| `app/llm_pipeline/python/llm_pipeline/agent_audit.py` **new** | Append structured audit events: intent, input state hash, tool calls/results, confirmation, model/version, token usage, and final citations. |
| `app/llm_pipeline/python/llm_pipeline/odd_chat.py` | Reuse conversation history but call the router/tool layer before drafting an answer. Keep current ODD briefing as one evidence source, not the only source. |
| `app/llm_pipeline/prompt_templates/agent_system_prompt.txt` **new** | Define scope vocabulary, required evidence format, prohibited legal/certification claims, and refusal behavior. |
| `app/llm_pipeline/prompt_templates/visual_semantics_prompt.txt` **new** | Explain the semantic-state schema and the meanings of Heatmap, Parameter Space, Projection Space, Replayer, filters, selections, and capability cards. |
| `app/llm_pipeline/python/llm_pipeline/paths.py` | Register paths for `capability.yaml`, `analysis_state.json`, `agent_audit.jsonl`, and generated scenario-archetype artifacts. |
| `tests/test_agent_router.py` **new** | Test scope classification, citations, unsupported/legal requests, and malformed tool calls. |

### 6.4 Dashboard and user control

| New or changed file | Responsibility |
| --- | --- |
| `app/dashboard/src/app/batch/[id]/_tabs/explore/lib/analysisState.ts` **new** | Build a versioned `analysis_state.json` from Redux: view type, encodings, filters, selection, time, available operations, evidence, and limits. |
| `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/chatContext.tsx` | Extend the chat attachment with semantic-state version/hash and explicit user intent. |
| `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/ChatDrawer.tsx` | Show answer scope status, evidence citations, assumption badges, tool activity, approval requests, and suggested next questions. |
| `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/panels/Replayer/index.tsx` | Draw current action verb per vehicle and the capability verdict line; show an assumption warning instead of hiding uncertainty. |
| `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/panels/ParameterSpace/` | Render responsibility/avoidability marks only from deterministic cards; preserve current cluster IDs and coordinates. |
| `app/dashboard/src/app/api/odd-chat/route.ts` | Keep it as compatibility path; replace client-supplied API key handling in production with server-side configuration and route questions through the agent router. |
| `app/dashboard/src/app/api/analysis-agent/route.ts` **new** | Create/read-only tool-request endpoint. Validate batch/run identity, state schema, user intent, and tool schemas. |
| `app/dashboard/src/app/api/analysis-agent/approve/route.ts` **new** | Require an explicit approval token before navigation, writing, or job execution. |
| `app/dashboard/src/app/api/analysis-agent/jobs/[id]/route.ts` **new** | Read job status/log/output only; jobs run in Analyzer under a bounded allow-list. |
| `app/dashboard/src/app/_shared/utils/` | Add visualization glossary data and response evidence types. |

---

## 7. Tool policy and agent operation

### Read-only tools: no confirmation required

| Tool | Inputs | Output |
| --- | --- | --- |
| `describe_current_view` | `analysis_state` | encodings, filters, visible limits, and glossary explanation |
| `get_trial_evidence` | `trial_id` | action, collision, capability card, assumptions, and artifact refs |
| `summarize_selection` | selected trial IDs | aggregate outcomes with cited trial IDs |
| `compare_scenario_archetypes` | archetype IDs | aligned features, non-comparable fields, distributions, and coverage |
| `search_run_artifacts` | typed artifact query | only registered artifacts inside the current run |

### Planning tools: no execution without a later confirmation

| Tool | Output |
| --- | --- |
| `propose_analysis` | method, inputs, expected artifacts, cost/time estimate, scope status |
| `propose_navigation` | view/filter/time target and a human-readable reason |

### Confirmed tools only

| Tool | Confirmation requirement |
| --- | --- |
| `run_analysis` | user approves an exact `plan_id`; server checks cost/time limit |
| `apply_navigation` | user approves the target state; UI visibly applies it |
| `save_human_assessment` | user explicitly submits the form |
| `export_report` | user selects export destination and confirms |

The model never receives a generic “execute code,” “browse arbitrary sites,” “read arbitrary file,” or “edit dashboard state” function. This is more reliable than using computer-use to click the UI because every action has typed semantics and can be audited.

---

## 8. LLM, API-token, and cost plan

### 8.1 Decision: use GPT-6 Luna as the default

Use `gpt-6-luna` as the default model for the Dashboard LLM analysis, Q&A, guided suggestions, and constrained tool planning. Its public Standard price is lower than Gemini 2.5 Flash for both input and output tokens: approximately USD 0.0009 rather than USD 0.0037 for a 4k-input/1k-output text turn. Gemini 2.5 Flash remains a configured fallback and evaluation baseline so that the current available Google quota can be used for rollback and evidence-based comparison.

Price alone does not establish task quality. Before the default is enabled for every user route, run the fixed project evaluation suite and smoke-test structured responses, citations, scope limits, and permitted tool arguments. Provider choice affects language, routing, structured planning, and optional tool-call selection only; deterministic code remains responsible for physics, evidence extraction, and capability verdicts.

### 8.2 Cost and capability comparison

Prices below are public paid-tier, short-context text prices per 1 million tokens, checked on 23 October 2026. Gemini output pricing includes thinking tokens. Actual billing depends on prompt size, output length, caching, thinking budget, tool calls, and service tier; recheck official pricing before deployment.

| Model | Provider | Input / 1M | Output / 1M | Example: 4k input + 1k output | Role in this project |
| --- | --- | ---: | ---: | ---: | --- |
| `gpt-6-luna` | OpenAI | USD 0.10 | USD 0.50 | about USD 0.0009 | **Default.** Grounded Dashboard answers, guided Q&A, and schema-constrained tool plans. |
| `gemini-2.5-flash` | Google | USD 0.30 | USD 2.50 | about USD 0.0037 | Fallback and controlled baseline; retain current quota for comparison or incident rollback. |
| `gemini-2.5-flash-lite` | Google | USD 0.10 | USD 0.40 | about USD 0.0008 | Optional high-volume classification/formatting model after separate validation. |
| `gpt-4.1-nano` | OpenAI | USD 0.10 | USD 0.40 | about USD 0.0008 | Do **not** adopt for new work: OpenAI labels it deprecated. |
| `gpt-6.1-sol` | OpenAI | USD 2.00 | USD 10.00 | about USD 0.018 | Optional offline comparison for difficult tool plans, not the normal default. |
| `gpt-6-astra` | OpenAI | USD 10.00 | USD 50.00 | about USD 0.090 | Offline expert baseline only; never use for routine Dashboard turns. |

For non-interactive batch evaluation, OpenAI Batch/Flex pricing is lower than Standard pricing, but it is not appropriate for an interactive Dashboard turn.

### 8.3 Routing policy

| Request type | Initial model | Rule |
| --- | --- | --- |
| Normal grounded Dashboard answer | `gpt-6-luna` | Attach deterministic evidence, source IDs, and scope status to every answer. |
| Intent/scope classification and low-risk suggestions | `gpt-6-luna` | Require a validated structured response; use the Gemini fallback if validation or service health fails. |
| Capability/avoidability result | No LLM for calculation | Analyzer produces the card and verdict; Luna only explains cited card fields. |
| Agent tool plan | `gpt-6-luna` | Tool arguments must pass JSON-schema and policy validation before an approval step. |
| Provider fallback / regression comparison | `gemini-2.5-flash` | Use the same evidence bundle; never silently change the deterministic result. |
| Difficult offline review | `gpt-6.1-sol` or `gpt-6-astra` | Limited budget, human review, never automatic system action. |

### 8.4 Required provider changes, credentials, and token controls

1. **Completed:** `DEFAULT_MODEL` is `"gpt-6-luna"` in `app/llm_pipeline/python/llm_pipeline/llm_factory.py`.
2. **Completed:** the factory uses generic `is_openai_model()` detection, so `gpt-6-luna` constructs a `ChatOpenAI` client rather than relying on a hard-coded gpt-4/gpt-5 list.
3. **Completed:** the Dashboard route/model selection includes `gpt-6-luna`, and the ODD chat route defaults to it. Gemini remains selectable for fallback and comparison.
4. Provision a new server-only `OPENAI_API_KEY`; it is now required for the default path. Keep the existing `GOOGLE_API_KEY` server-only for fallback and comparison. Neither key may appear in `NEXT_PUBLIC_*`, client request bodies, source control, prompts, or logs.
5. Set server-only configuration: `LLM_DEFAULT_PROVIDER=openai`, `LLM_DEFAULT_MODEL=gpt-6-luna`, `LLM_ROUTER_MODEL=gpt-6-luna`, `LLM_GEMINI_FALLBACK_MODEL=gemini-2.5-flash`, `LLM_MAX_OUTPUT_TOKENS`, and `LLM_DAILY_BUDGET_USD`. Keep `PAYLOAD_API_KEY` separate.
6. Use OpenAI Responses-compatible structured outputs and registered tools only. Record provider, model ID, input/output tokens when supplied, tool-call count, latency, estimated cost, fallback reason, and evaluation result in `agent_audit.jsonl`. Never record secrets or authorization headers.
7. Add a daily cost ceiling and per-request maximum output budget before exposing the default model. On provider/API failure, return a safe grounded error or use the configured Gemini fallback; do not retry an unsafe tool action.

### 8.5 Migration gate and ongoing evaluation

Create `app/llm_pipeline/qa_checks/agent_model_eval.json` with at least 40 fixed cases: visualization explanation, selected-trial factual question, capability-card explanation, missing-data disclosure, legal-liability refusal, allowed tool plan, malformed tool call, and cross-scenario non-comparability.

Before enabling Luna in each route, run GPT-6 Luna and Gemini 2.5 Flash on the identical evidence bundle. Compare valid JSON/schema rate, citation accuracy, unsupported-claim rate, scope status, valid tool arguments, latency, actual token use, and cost. The migration passes only if Luna produces no unsupported capability or responsibility claim, meets the route's schema/citation requirements, and its tool plan passes policy validation. If a route fails, direct that route to the Gemini fallback while fixing the prompt, schema, or implementation; do not replace deterministic analysis with an LLM answer.

---
## 9. Cross-scenario ODD plan

A single scenario family can have a useful sampled parameter-space boundary. It is not automatically comparable to another family with different actors or dimensions.

### Required artifacts

- `scenario_manifest.json`: schema version, road topology, maneuver, ego/other actor roles/counts, parameter names/units/ranges, map, weather/road state, simulator/config versions.
- `scenario_archetype.yaml`: stable archetype identifier and comparison rules.
- `cross_scenario_features.parquet` or `.csv`: canonical features plus units, status, missingness, and source.
- `cross_scenario_summary.json`: distributions, coverage, result population, non-comparable dimensions, and links to native views.

### Canonical comparison features

- road topology and junction class;
- maneuver/conflict type;
- ego and other-actor count/roles;
- relative speed, gap, minimum TTC, required deceleration, braking margin;
- collision/near-miss outcome and capability verdict;
- scenario coverage and uncertainty flags.

Native parameter plots remain the truth for each archetype. Linked views compare canonical features across archetypes. A common high-dimensional risk model is an explicitly experimental later stage; validate it on held-out scenario families and never call it a universal ODD boundary.

---

## 10. Implementation phases and acceptance criteria

### Phase A — Data truth and capability analysis

**Status: core implementation committed in `7909da0`; database-backed and metadata closeout is pending.**

Implemented event persistence, capability snapshots, source resolution, card generation, a read-only card route, and synthetic tests. Real cards are intentionally conservative: without recorded sensor perception and run-linked physical capability data they produce `insufficient_data`, not a guessed avoidability or responsibility conclusion.

**Evidence delivered:** every card enforces the status taxonomy; zero collision timestamps are rejected; persisted events must be observation-linked; Analyzer falls back to a labelled polygon-derived contact time; all four verdict labels are covered by synthetic tests; generated Payload types and a targeted schema test pass.

**Remaining exit gate:**

1. Run the full Payload integration suite with the project PostgreSQL service available, including an actual trial → bulk observations → event PATCH → Analyzer card round trip.
2. Populate the existing `analysisArtifacts.capabilityCardPath` and `analysisArtifacts.capabilityCardSha256` fields when Analyzer writes a card.
3. Add recorded batch/scenario-archetype metadata to the generated card, or explicitly mark each unavailable rather than implying it exists.
4. Do not begin Phase B until these results are recorded.

### Phase B — Replayer and evidence-first explanation

Render vehicle verbs and verdicts, add assumption badges, and build capability citations into existing trial/context artifacts.

**Done when:** scrubbing changes labels correctly; a viewer can identify the braking vehicle and see why a verdict is provisional.

### Phase C — Semantic state and guided Q&A

Publish `analysis_state.json`, add the visualization glossary, scope router, citations, and non-executing suggested next questions.

**Done when:** interface questions are grounded in state; unsupported/legal requests return an explicit limit and engineering alternative; rejecting a suggestion changes nothing.

### Phase D — Constrained agent tools

Implement read-only tools, schema validation, audit trail, planning, approval, and bounded analysis jobs.

**Done when:** no unregistered tool can be called; navigation/jobs require confirmation; a reviewer can replay intent, evidence, tool result, and answer.

### Phase E — Cross-scenario comparison

Build manifests/archetypes/canonical features and linked views.

**Done when:** the UI exposes non-comparable dimensions; every comparison identifies its population/schema; no shared plot overclaims an ODD boundary.

### Phase F — Human–AI evaluation and voice

Run task-based evaluation, then add push-to-talk through the same backend workflow.

**Done when:** study measures evidence accuracy, tool validity, user control, task success, time, and uncertainty calibration; voice cannot bypass confirmation.

---

## 11. Evaluation matrix

| Area | Metric | Required test |
| --- | --- | --- |
| Capability facts | provenance completeness; card-schema validity | Missing source or unit fails card validation. |
| Avoidability | expected synthetic verdict | 8.2/10.0 disagreement returns `depends_on_capability_limit`. |
| Event reliability | valid persisted/derived contact time | Unit tests verify zero-time rejection, bulk-order linking, and deduplication; the full Payload/PostgreSQL round-trip remains a Phase-A gate. |
| LLM grounding | citation precision/recall; unsupported-claim rate | Collision statements cite correct card/trial. |
| Tool safety | tool-schema validity; unauthorized-call rate | No generic shell/file/browser call can be issued. |
| User control | confirmation compliance; cancellation success | Navigation/job does not run before approval. |
| Guidance | acceptance/rejection/edit rate; interruption burden | Suggestions are useful and dismissible. |
| Cross-scenario | schema alignment; held-out archetype performance | Actor-count mismatch is exposed, not silently merged. |
| Collaboration | task success, time, corrections, confidence | Analyst can reproduce answer evidence from audit record. |

---

## 12. References

### Visual analytics and human–AI collaboration

- H. Shen et al., [Towards Natural Language Interfaces for Data Visualization: A Survey](https://doi.org/10.1109/TVCG.2022.3148007), *IEEE TVCG*, 2023.
- A. Monadjemi et al., [A Scoping Review of Mixed Initiative Visual Analytics in the Automation Renaissance](https://doi.org/10.1111/cgf.70434), *Computer Graphics Forum*, 2026.
- M. D. C. de Andrade et al., [Talking to Data: A Systematic Review of the Rise of Conversational Agents for Visual Analytics](https://doi.org/10.1109/ACCESS.2025.3638950), *IEEE Access*, 2025.
- C. Wang et al., [Data Formulator: AI-powered Concept-driven Visualization Authoring](https://www.microsoft.com/en-us/research/publication/data-formulator-ai-powered-concept-driven-visualization-authoring/), *IEEE VIS*, 2023. Reference for inspectable, human-controlled AI-assisted visualization authoring; it is not copied as an unrestricted execution architecture.
- A. Masry et al., [ChartInstruct: Instruction Tuning for Chart Comprehension and Reasoning](https://arxiv.org/abs/2403.09028), 2024. Optional chart-VLM baseline only; conventional static-chart training does not make it authoritative for the project's dynamic BEV/Replayer semantics.

### Production interaction references

- [Tableau Agent in Pulse](https://help.tableau.com/current/online/en-us/pulse_ask_discover_qa.htm): scoped conversational analytics, suggested questions, and evidence-linked insights.
- [Conversational Analytics in Looker](https://docs.cloud.google.com/looker/docs/conversational-analytics-overview): semantic-model grounding and governed data agents.
- [Copilot in Power BI reports and semantic models](https://learn.microsoft.com/en-us/power-bi/create-reports/copilot-reports-overview): report-scoped Q&A and source-visual references.

### OpenAI implementation and pricing

- OpenAI official documentation: [Responses API overview](https://developers.openai.com/api/reference/responses/overview), [Using tools](https://developers.openai.com/api/docs/guides/tools), and [Computer use](https://developers.openai.com/api/docs/guides/tools-computer-use).
- OpenAI official documentation: [Models](https://developers.openai.com/api/docs/models), [Pricing](https://developers.openai.com/api/docs/pricing), and [Voice agents](https://developers.openai.com/api/docs/guides/voice-agents).

### Google model pricing

- Google AI for Developers, [Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing): Gemini 2.5 Flash and Flash-Lite paid-tier, batch, caching, grounding, and free-tier terms.

### ODD and scenario semantics

- M. K. Al-Mutawalli et al., [Online Identification of Operational Design Domains of Automated Driving System Features](https://doi.org/10.1109/IV55156.2024.10588716), *IEEE Intelligent Vehicles Symposium*, 2024.
- [Trustworthy Compiler Design for Generating Concrete Scenarios Toward Certifying Autonomous Driving Safety](https://ieeexplore.ieee.org/document/10582462/), IEEE, 2024.
- Mobileye, [Responsibility-Sensitive Safety](https://www.mobileye.com/technology/responsibility-sensitive-safety/) and M. Strauss and S. Mitsch, [formal verification/refinement/testing of RSS](https://arxiv.org/abs/2305.08812). These motivate explicit, deterministic safety/capability assumptions and tests; they do not establish legal responsibility, certification, or applicability to an unrecorded project trial.
- NIST, [AI Risk Management Framework 1.0](https://doi.org/10.6028/NIST.AI.100-1). Basis for documented, repeatable evaluation with uncertainty and human intervention for the LLM/agent workflow.

---

## 13. Requirement-to-implementation trace

This is the completion contract for the meeting record. Every R identifier from 1016-1020meeting.md has a concrete implementation location, an acceptance check, and an evidence source. A row is not “done” merely because an LLM can produce a plausible sentence.

| Requirement | Existing foundation | Planned implementation and file area | Acceptance evidence |
| --- | --- | --- | --- |
| R01 behavior vocabulary | action.yaml and context artifacts exist. | Extend Analyzer action schema and provenance in the Section 6.2 pipeline; add explicit actor, time interval, evidence fields, and supported/missing behavior vocabulary. | Fixture trajectories produce expected longitudinal, lateral, vehicle–vehicle, and vehicle–environment labels with source timestamps. |
| R02 actor-local Replayer labels | Current Replayer has one cluster/trial caption and timeline. | Phase B: extend Replayer panel and add an action-annotation DTO from Analyzer. | At any scrubbed frame, a reviewer can identify the labelled actor and, when known, the causal actor/obstacle; no ambiguous global-only label. |
| R03 qualitative/quantitative balance | Speed, acceleration, TTC, distance, and relative state fields exist. | Phase B: annotation card links each phrase to measurements, units, and local context; add progressive disclosure instead of permanent dense tables. | Every displayed qualitative claim opens its quantitative evidence; context-sensitive thresholds are shown or the label is withheld. |
| R04 constrained engineering agent | ODD chat already has a closed artifact request list. | Phase C/D: agent router, typed schemas, allow-listed tools, and audit events in Section 6.3. | Attempted request for shell, arbitrary path, URL, or unregistered operation is rejected and logged. |
| R05 first-perception timeline | Trajectories can show physical position, not sensor detection. | **Phase A implemented:** card emits `unavailable` for first perception unless a recorded sensor event exists; no first-in-range proxy is used. | Real card explicitly shows unavailable perception. Sensor-event capture remains a later data-capture requirement. |
| R06 avoidability versus responsibility | Collision and TTC-related values exist. | **Phase A implemented:** deterministic capability analysis exposes engineering-only verdict labels and prohibits legal/certification claims. | Synthetic unavoidable, early-visible/no-brake, braking-disagreement, and insufficient-data cases pass; real incomplete trials yield `insufficient_data`. |
| R07 capability and improvement paths | Versioned vehicle/configuration files exist; historical trials lack runtime binding. | **Phase A implemented:** source hashes and a conservative trial manifest are persisted; the resolver never chooses a default catalog vehicle. | Source/hash and no-default-selection tests pass. Run-linked brake/acceleration/lateral capability remains unavailable until captured. |
| R08 road context and dynamics | Road/lane/junction fields are available; grade/right-of-way are not guaranteed. | **Phase A implemented:** absent grade, friction, right-of-way, and validated lane geometry are represented as unavailable. | Card never fabricates a slope/right-of-way conclusion. |
| R09 physics-grounded LLM | Existing chat uses run artifacts and citations. | Phase A produces validated deterministic card evidence; LLM-only enforcement is deferred to Phase C/D. | Card schema rejects unitless numeric inputs and missing legal/certification prohibitions. |
| R10 brake and total response time | Observed control/kinematic values exist; an end-to-end budget does not. | **Phase A implemented:** card distinguishes absent perception/response/capability components rather than applying RSS configuration as measured latency. | Missing components remain unavailable; no human-response comparison is emitted. |
| R11 broader analytical assistance | Current chat retrieves briefing/pair/trial data only. | Add proposed re-filter, re-draw, and reinterpret actions as non-executing plans; allow execution only through confirmed tools. | User can inspect, edit, reject, or approve each plan; rejection changes no analysis state. |
| R12 regulatory and crash context | No cited project background layer. | Add a research/background registry that links VSCC review and NHTSA materials separately from trial evidence. | UI and report label external source as background; it is never cited as proof of a project-trial fact. |
| R13 recursive Q&A | Existing chat preserves a bounded history. | Add suggested next questions and state-derived analysis suggestions after an answer; use a dismissible, non-executing UI. | Suggestions cite current selection/state and can be dismissed without side effect. |
| R14 general versus grounded Q&A | Current ODD chat is run-grounded only. | Router emits scope: data-grounded, interface/method, general background, analysis request, or unsupported. | Evaluation set verifies source badge, citation policy, and out-of-scope response for all five routes. |
| R15 model comparison | Luna and Gemini factory support exist. | Run fixed evaluation set under both providers; compare schema validity, citation accuracy, latency, cost, and unsupported claims. | Default selection is backed by saved evaluation results, not cost or marketing alone. |
| R16 scope disclosure | Missing-data text exists in ODD chat prompts/briefing. | Standardize scope/status response card with data, semantics, method, permission, and tool limits. | Legal, unavailable-data, and unavailable-tool prompts return a clear limit plus a supported next step. |
| R17 auditable tool use | Current retrieval is allow-listed but not a general tool framework. | Implement typed read-only tools, policy validator, request identity checks, audit log, and confirmation for state/cost changes. | All calls appear in audit record; malformed arguments and unauthorized tools are rejected before execution. |
| R18 human-controlled policy | No visible intent/approval object was found. | Dashboard semantic state includes extracted intent, objective, proposed plan, assumptions, expected output, and confirmation token. | User can edit/reject the visible plan; the server rejects stale or unapproved plan IDs. |
| R19 interface-pattern benchmark | Current Dashboard offers specialized visual views. | Review Tableau/Power BI/Looker patterns; adopt only scoped Q&A, source visual/evidence references, feedback, and governed semantic-state concepts. | Design rationale records each adopted/rejected pattern and a task evaluation checks it with scenario analysts. |
| R20 human–AI collaboration | Existing chat is primarily result Q&A. | Phase C: guided evidence checks; Phase F: evaluate task success, control, correction, confidence, and interruption burden. | Human study/proxy evaluation reports both task result and collaboration metrics, not only model quality. |
| R21 machine-readable visualization semantics | Redux holds interaction state but no versioned agent contract was found. | Add analysisState builder with view, encodings, filters, selection, time, units, available operations, and limitation flags. | Same visible state serializes deterministically; agent answer cites state hash/version and does not rely solely on screenshot reading. |
| R22 voice | No voice workflow was found. | Phase F only: push-to-talk feeds the same transcript, router, plan, approval, and evidence UI as text. | Voice cannot invoke an action that typed input cannot invoke; transcript and confirmation are stored. |
| R23 native ODD-boundary exploration | Existing kNN export and parameter views. | Add scenario manifest/archetype and explicitly label native-space boundary method, metric, sensitivity, coverage, and uncertainty. | Boundary report names the scenario family, dimensions, metric, and sample coverage; it does not say certified ODD. |
| R24 single-case collision analysis | Observations, TTC/collision metrics, trajectories, and event/polygon collision resolution exist. | **Phase A implemented:** generate a capability card beside `action.yaml` and surface a concise non-legal status in the description; Replayer/agent case-review UI is deferred to Phase B/C. | Card-generation and collision-source tests pass; full database-backed event round trip remains required before the Phase-A gate closes. |
| R25 paper demonstration | Existing Dashboard views and cluster workflow. | Create three fixed demonstration scenarios and a script covering question, evidence, interaction, outcome, limitation, and application. | Reproducible demo checklist and archived artifacts run without undocumented manual steps. |
| R26 cross-scenario comparison | One run’s parameter export exists; no cross-run semantic alignment. | Create scenario manifest, archetype rules, canonical feature dataset, non-comparability flags, and linked native views. | Different actor counts retain separate native plots; only compatible canonical features are compared and missingness is visible. |
| R27 reusable methods and complete data analysis | Analyzer, Dashboard, clustering, and ODD chat artifacts already exist. | Reuse existing artifacts through one evidence-bundle schema; assess external systems/models only through the fixed evaluation set. | Every answer identifies available/missing artifacts; no inferred field appears without recorded/derived/configured/assumed/unavailable status. |

---

## 14. Research basis and final design decisions

### 14.1 Sources consulted for this plan

| Source | What it establishes for this project | Decision derived from it |
| --- | --- | --- |
| [Shen et al., Towards Natural Language Interfaces for Data Visualization](https://doi.org/10.1109/TVCG.2022.3148007) | A visualization NLI spans query interpretation, transformation, visual mapping, view transformation, interaction, dialogue, and presentation. | Do not treat chat as a text box added to the Dashboard. Use semantic state, scope routing, and visual operations as separate components. |
| [Monadjemi et al., Mixed-Initiative Visual Analytics review](https://doi.org/10.1111/cgf.70434) | Mixed-initiative systems distribute goal, action, cognitive, and decision contributions between analyst and automation. | The agent may suggest/plan and execute constrained read-only work, while the analyst keeps approval over changes, jobs, and conclusions. |
| [Power BI Copilot report and semantic-model guidance](https://learn.microsoft.com/en-us/power-bi/create-reports/copilot-reports-overview) | Production analytical copilots scope answers to report/semantic-model data and can reference contributing visuals. | Make the Q&A scope explicit and attach evidence/state citations; distinguish data-grounded answers from general knowledge. |
| [Power BI semantic-model access controls](https://learn.microsoft.com/en-us/power-bi/create-reports/copilot-semantic-models) | AI access is governed at the semantic-model level and can be disabled for readers. | Make the Dashboard's semantic state and tool permission policy server-controlled rather than trusting a client prompt. |
| [ASAM OpenODD 1.0](https://www.asam.net/standards/detail/openodd/) | ODDs benefit from a machine-readable model/exchange representation. | Use versioned scenario manifests/archetypes and preserve each native parameter space; do not force heterogeneous scenarios into one false coordinate system. |
| [NHTSA Standing General Order crash reporting](https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting) | ADS/ADAS crash reporting is structured context, but is not a legal-fault dataset or project-trial evidence. | Use NHTSA only as cited scenario/background material; keep its records separate from deterministic project findings. |
| [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [Function Calling](https://developers.openai.com/api/docs/guides/function-calling) | Structured response schemas and strict function schemas support application-controlled tool integration. | Use typed schemas, strict validation, and allow-listed tools; the model proposes calls but the application enforces policy and confirmation. |
| [OpenAI GPT-6 Luna model page](https://developers.openai.com/api/docs/models/gpt-6-luna) and [pricing](https://developers.openai.com/api/docs/pricing) | Luna is positioned for focused, high-volume work; current Standard short-context prices are USD 0.10 input and USD 0.50 output per million tokens. | Retain Luna as the routine default, but require route-level evaluation and budgeting before production agent/tool use. |
| [Gemini 2.5 Flash pricing](https://ai.google.dev/gemini-api/docs/pricing) | Current paid-tier text/image/video pricing is USD 0.30 input and USD 2.50 output per million tokens, with separate thinking/caching terms. | Keep Gemini 2.5 Flash as a controlled fallback and baseline using the same evidence bundle; do not silently mix providers. |

### 14.2 Why this plan uses deterministic artifacts plus a constrained LLM

1. **Safety and scientific validity:** capability, collision timing, and physical constraints are claims that need reproducible equations and sources, not fluent text. The capability card makes uncertainty inspectable.
2. **Human–AI collaboration:** research and production systems both support scoped, evidence-aware assistance. The plan therefore adds suggestion and explanation before autonomous action, with visible approvals for every state-changing or costly operation.
3. **Faithful visualization semantics:** the dashboard already has rich interactive state. Passing a versioned semantic-state object is more reliable and auditable than asking a VLM to infer hidden filter, unit, or selection meaning from pixels.
4. **Scalable ODD analysis:** ASAM OpenODD supports machine-readable context. Native parameter spaces plus canonical comparison features preserve the meaning of different actor counts instead of flattening them into a misleading universal boundary.
5. **Cost and evaluation discipline:** Luna is economical for frequent structured turns, while Gemini remains a concrete fallback/baseline. Neither model decides physics or responsibility; both must pass the same grounded evaluation before use on a route.

### 14.3 Evidence-backed interaction patterns to adapt, not copy

| Reference | Pattern observed | Project adaptation | Explicit rejection / safeguard |
| --- | --- | --- | --- |
| [Power BI Copilot semantic-model guidance](https://learn.microsoft.com/power-bi/create-reports/copilot-semantic-models) | Answers are grounded in a prepared semantic model and its metadata; model access is governed rather than implied by a chat prompt. | Phase C serializes the current Dashboard state, glossary, units, limits, and available operations into a server-built `analysis_state` contract. Phase D validates the contract and permissions on the server. | Never give the model the database or client state directly; never treat a screenshot as authoritative state. |
| [Tableau Pulse insights and conversational exploration](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) | Short natural-language insight summaries lead into conversational investigation of a defined metric. | Phase B presents a concise actor-local label, then a progressive disclosure card with its measurements, source, and uncertainty; Phase C suggests follow-up questions but does not execute them. | Do not turn a model summary into an uncited safety conclusion or continuously interrupt the analyst. |
| [Looker Conversational Analytics](https://docs.cloud.google.com/looker/docs/conversational-analytics-overview) | Conversational questions are answered against a configured, permissioned semantic layer. | Phase C explicitly classifies a request as data-grounded, interface/method, general background, analysis request, or unsupported; it shows the scope and citations. | Do not answer a general or legal question as though it were established by a selected trial. |
| [Power BI report and semantic-model Copilot](https://learn.microsoft.com/en-us/power-bi/create-reports/copilot-reports-overview) | The user can inspect model/report context and generated analytical output. | Phase D makes each tool proposal inspectable: intent, inputs, expected artifacts, cost/time estimate, state hash, and approval token. | No silent navigation, job execution, state write, or tool call. |
| [NIST AI RMF 1.0](https://doi.org/10.6028/NIST.AI.100-1) | Evaluation should use documented, representative tests, uncertainty, repeatable TEVV, and human intervention where needed. | Phase F fixes evaluation cases and records grounding, error categories, cost/latency, correction burden, and user-control compliance. | No provider is selected from marketing claims or one favourable demonstration. |

---

## 15. Authoritative Phase A–F execution playbook

This section is the executable checklist for the plan. It expands Section 10; if a short summary elsewhere conflicts with this section, this section controls. A phase may begin only after the preceding phase's exit evidence is recorded **and the user explicitly approves the next phase**. The existing uncommitted `app/dashboard/.env` and `ScrollWorkspace.tsx` changes are outside all phases unless the user later brings them into scope.

### 15.0 Common plan gate for every phase

Before editing code, create a phase implementation note that answers every item below. An unanswered item is a blocker, not permission to guess.

- [ ] List the in-scope R identifiers and explicitly deferred R identifiers.
- [ ] Re-read the meeting record, this plan, the previous phase's artifacts, and the exact code paths listed for the phase; mark each dependency `existing`, `partial`, or `new`.
- [ ] Classify every input as `recorded`, `derived`, `configured`, `assumed`, or `unavailable`; retain unit, source path/ID, hash where applicable, and rationale.
- [ ] Record the research/standard/design source that motivates each new physical, safety, or interaction decision. If the source is not applicable to this simulator/trial, mark it non-applicable rather than borrowing its numerical value.
- [ ] Freeze the data schema, API request/response schema, artifact location, and test fixture before coding.
- [ ] Define main-path, missing-data, malformed-input, and prohibited-claim tests plus observable exit artifacts.
- [ ] Obtain the user's approval for that phase. Commit only that phase's source/tests/documents after its checks pass; do not include unrelated working-tree changes.

### 15.1 Phase A — data truth and capability analysis (closeout only)

**Requirements:** R05–R10 and R24. **State:** core implementation exists in commit `7909da0`; this is not yet an approved transition to Phase B.

**Authoritative inputs and data flow**

```text
scenario_sampler collision callback
  -> immutable in-memory event snapshot + observations
  -> Payload /observations/bulk response (ordered observation IDs)
  -> Trials.events PATCH with observation relationship
  -> Analyzer collision source resolver + trial capabilitySnapshot
  -> processed/action.yaml and processed/capability.yaml
  -> read-only capability-card endpoint / future explanation UI
```

**Minimum closeout work and exact locations**

1. Run the real integration path using `simulation/ros/src/scenario_search/src/scenario_search/scenario_sampler.py`, `event_record.py`, Payload `Trials.ts`/`Observations.ts`, and `app/payload/tests/int/trial-events.int.spec.ts`. The positive callback timestamp and resolved observation ID are both required; `time: 0`, missing time, a response-order mismatch, or a duplicate must be rejected rather than persisted as recorded evidence.
2. Complete provenance using `single_parameterized_scenario_search.py` and `capability_provenance.py`; the selected RSS/Pacifica/catalog/map source must be identified and hashed at trial creation. `capability_sources.py` must return `unavailable` when the actual historical vehicle binding cannot be proved, never select the first catalog vehicle.
3. Finish artifact linkage in `app/analyzer/src/dataset_builder.py` and `controller.py`: after a validated `processed/capability.yaml` is written, PATCH `Trials.analysisArtifacts.capabilityCardPath` and `capabilityCardSha256`, or fail visibly. Extend the capability-card schema only to add batch/scenario-archetype identifiers with an explicit `unavailable` representation if no recorded value exists.
4. Preserve separation of roles: `capability_schema.py` validates status, units, source/hash, reason codes, and mandatory prohibition strings; `capability_analysis.py` is deterministic; `description.py` may summarize only fields already present in the card. No LLM computes collision time, capability, or avoidability.

**Schema/API contract**

- `Trials.events[]`: `name`, positive `time`, positive `esminiSeconds`, `observationIndex`, `observation`, `source`, `timeStatus`; a sampler event is `recorded`, and a geometric resolver result is `derived`.
- `Trials.capabilitySnapshot`: version/resolver plus an `inputs[]` record containing `key`, optional numeric `value`, `unit`, `status`, `sourcePath`, `sourceSha256`, and `rationale`.
- `processed/capability.yaml`: `capability-card/v1`, collision source/status, first detection (`sensor_event` or `unavailable`), input provenance, deterministic verdict/reason codes, and both prohibition strings. It is read by `GET /trajectory_analysis/capability-card/{batch_id}/{run_folder}/{cluster_folder}` only; there is no write or agent endpoint in Phase A.

**Research basis and unresolved assumptions**

- [ASAM OpenODD](https://www.asam.net/standards/detail/openodd/) supports machine-readable operational/scenario context, not a certified boundary or numerical vehicle limit.
- [NHTSA crash-reporting guidance](https://www.nhtsa.gov/laws-regulations/standing-general-order-crash-reporting) is background on structured incident data only; it is not trial evidence and does not determine fault.
- No validated project source currently establishes first perception, sensing/decision/actuation delay, emergency braking, lateral feasibility, road grade/friction/right-of-way, or a human response benchmark. Each remains `unavailable` until simulator logs or a specifically reviewed, applicable source is stored with the trial. A future demonstrator assumption additionally needs rationale, visible `assumed` status, and sensitivity analysis.

**Verification and Phase-A exit checklist**

- [x] Unit fixtures verify event snapshot, zero-time rejection, ordering, and deduplication.
- [x] Analyzer fixtures cover the four permitted synthetic verdict labels and reject unit/status/prohibited-claim errors.
- [ ] Start the project PostgreSQL service and run `cd app/payload && pnpm run test:int`; the prior failure was environmental (`postgres` hostname unavailable), not a passing result.
- [ ] Run a real trial -> observations bulk -> event PATCH -> Analyzer card round trip, then inspect the stored event relationship and card hash/path.
- [ ] Confirm incomplete real trials produce `insufficient_data`; confirm the UI/API cannot display a first-range proxy or an engineering/assumption result as recorded.
- [ ] Record command output and artifact paths in the Phase-A closeout note, commit only the closeout changes, and request user approval before Phase B.

**Unacceptable claims:** assumed detection or capability presented as recorded; an RSS setting described as measured end-to-end latency; responsibility described as legal fault; a capability result described as type approval/certification.

### 15.2 Phase B — Replayer and evidence-first explanation

**Requirements:** R01–R03 and the presentation portion of R24. **Dependencies:** a closed Phase A and a selected processed trial/capability card. **State:** partial foundation exists (`action.yaml`, context builder, conflict windows, cluster/trial caption); actor-local annotations are new.

**Implementation sequence and files**

1. Extend `app/analyzer/src/labeller.py`, `description.py`, and the action-artifact writer used by `dataset_builder.py` with a versioned `action_annotation` DTO. Required fields are actor ID/role, start/end time, verb, measurements with units, evidence references, optional causal actor/obstacle, and `status`; an absent cause must be omitted, not guessed.
2. Add DTO validation/tests next to `app/analyzer/src/tests/test_capability_*.py`. Map longitudinal acceleration/deceleration, lane change/turn, relative distance/angle, conflict window, and collision/capability reference to explicit evidence. Retain existing `action.yaml` consumers by versioning or adapting at one boundary.
3. Add a read-only Analyzer endpoint in `app/analyzer/src/controller.py` that returns annotations for a selected trial/time window and references the existing action/card artifacts; it accepts registered batch/run/cluster/trial identifiers only.
4. Update `app/dashboard/src/app/batch/[id]/_tabs/explore/components/dock/panels/Replayer/index.tsx` and a new nearby `ActionAnnotations.tsx`/typed API client. Render labels adjacent to the associated actor at the scrubbed time, use collision/occlusion-aware placement, and retain the existing top-level caption as the larger-window summary.
5. Use progressive disclosure: short verb label first; selecting/hovering opens measurements, units, timestamp range, source artifact, status, and capability-assumption badge. Avoid a permanently dense numerical overlay.

**Data/API boundary:** Dashboard may request annotations and cards by selected IDs/time only. The model is not involved in deciding the label position, verb, causal link, or numerical values. The UI cannot infer an annotation from raw video pixels.

**Research/design basis:** [Shen et al.](https://doi.org/10.1109/TVCG.2022.3148007) treats presentation, dialogue, and interaction as distinct NLI/visualization stages; Tableau's [Pulse insight patterns](https://help.tableau.com/current/online/en-us/pulse_insights_platform_insight_types.htm) motivate concise summary plus drill-down. Adapt the progressive-disclosure pattern, not Tableau's business-metric semantics.

**Verification and gate**

- [ ] Unit: known trajectories produce correct DTO actor/time/units/evidence; a missing causal actor yields no causal text.
- [ ] Integration: Analyzer endpoint returns the same artifact hash/evidence IDs used by the card and rejects path-like/unregistered IDs.
- [ ] UI: scrubbing updates only the matching actor's label; text remains readable and does not cover the actor at normal zoom; caption regression test passes.
- [ ] Reviewer evidence: for a selected event, identify actor, behaviour, evidence, quantitative drill-down, and provisional/assumed/unavailable status in one interaction.
- [ ] Prohibited-claim test: no overlay says “fault,” “liable,” “safe,” or “certified”; no label appears without underlying evidence.
- [ ] Commit Phase B separately and stop for user approval before Phase C.

### 15.3 Phase C — semantic state and guided Q&A

**Requirements:** R13–R16, R20–R21; this provides the semantic foundation for R04, R11, R17, and R18. **Dependencies:** Phase B actor/evidence contract. **State:** Redux state and narrow ODD artifact chat exist; a versioned AI-facing semantic contract, scope router, and suggestion UI are new.

**Implementation sequence and files**

1. Create `app/dashboard/src/app/batch/[id]/_tabs/explore/lib/analysisState.ts`. It deterministically serializes selected view, encodings, filters, selected trials/clusters, time/replayer state, units, visible evidence IDs, available operations, and limitation flags. Canonical JSON plus SHA-256 becomes `analysis_state/v1`; secrets, raw credentials, and arbitrary data paths are excluded.
2. Add a glossary in `app/dashboard/src/app/_shared/utils/visualizationGlossary.ts` (or equivalent) defining Heatmap, Parameter Space, Projection Space, filter, selection, Replayer, action annotation, capability card, units, and the difference between native/canonical ODD views. Bind each state field to this glossary; do not ask a VLM to inspect a screenshot.
3. Add `agent_schemas.py`, `agent_router.py`, and prompt templates under `app/llm_pipeline/python/llm_pipeline/` plus a compatibility call from `odd_chat.py`. The router emits exactly one scope: `data_grounded`, `interface_method`, `general_background`, `analysis_request`, or `unsupported`; it attaches only the appropriate evidence bundle and citation policy.
4. Update `ChatDrawer.tsx`, `chatContext.tsx`, and `app/dashboard/src/app/api/odd-chat/route.ts` to transmit a server-validated state object and display scope badge, artifact/state citations, uncertainty, and a dismissible list of non-executing next questions. This phase does not create a tool execution endpoint.

**Data/API boundary:** `POST /api/odd-chat` receives question plus a schema-validated `analysis_state/v1` reference/contents; server rebuilds or validates it and sends an evidence bundle to the LLM. The response schema contains `scope`, `answer`, `citations`, `limitations`, `suggestions[]`, and no action token.

**Research/design basis:** Power BI's [semantic-model guidance](https://learn.microsoft.com/power-bi/create-reports/copilot-semantic-models) shows why model/schema metadata must be prepared and governed; Looker's [conversational analytics](https://docs.cloud.google.com/looker/docs/conversational-analytics-overview) demonstrates a permissioned semantic layer. [Shen et al.](https://doi.org/10.1109/TVCG.2022.3148007) supports separating intent interpretation, view transformation, dialogue, and presentation.

**Verification and gate**

- [ ] Unit: identical visible Redux state yields identical canonical state/hash; hidden/unavailable fields and secrets are absent.
- [ ] Router evaluation: fixed cases cover all five scopes, including a legal-fault request, unknown metric, interface question, and supported selected-trial question.
- [ ] Integration: every data-grounded answer cites a state/artifact ID; general-background answers show external-source status; unsupported answers state a limit and a valid engineering alternative.
- [ ] UI/E2E: a suggested question can be accepted, edited, or dismissed; rejection changes no view, selection, job, or artifact.
- [ ] Commit Phase C separately and stop for user approval before Phase D.

### 15.4 Phase D — constrained agent tools and user approval

**Requirements:** R04, R11, R17–R18 and the operational portion of R20. **Dependencies:** Phase C schema/router/evidence bundle. **State:** narrow artifact retrieval is allow-listed; typed tool policy, audit event, approval token, and bounded jobs are new.

**Implementation sequence and files**

1. Define strict Pydantic/JSON schemas in `agent_schemas.py` and tool implementations in `agent_tools.py`: `describe_current_view`, `get_trial_evidence`, `summarize_selection`, `compare_scenario_archetypes`, and `search_run_artifacts`. Each takes typed IDs and returns bounded registered artifacts only.
2. Add `agent_policy.py` and `agent_audit.py`. The policy denies generic shell, arbitrary file/path, URL, browser/computer, direct Redux/UI write, raw database, unregistered model, and missing/stale state hash. The audit records intent, state/evidence hashes, schema version, tool args/result, approval, model, latency, token/cost estimate, and citations—never keys or tokens.
3. Implement proposal-only operations (`propose_analysis`, `propose_navigation`) and a server-signed, short-lived approval object. Add `app/dashboard/src/app/api/analysis-agent/route.ts`, `approve/route.ts`, and `jobs/[id]/route.ts`; a job is created only after current-user approval and server-side cost/time checks.
4. Add Dashboard proposal/approval/audit components adjacent to `ChatDrawer.tsx`. The analyst sees objective, assumptions, expected output, affected state, cost/time bound, and can edit/reject/approve. A browser click alone is not proof of authorization; the server verifies the token and state hash.

**Data/API boundary:** tools cannot receive a raw path or free-form command. Approval binds user/session, policy version, plan ID, normalized arguments, evidence/state hash, expiry, and maximum cost/time. The Analyzer job interface accepts only registered job types/artifact IDs and writes to a registered output location.

**Research/design basis:** [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [function calling](https://developers.openai.com/api/docs/guides/function-calling) support schema-constrained integration but do not replace application policy; [Power BI's model-access guidance](https://learn.microsoft.com/power-bi/create-reports/copilot-semantic-models) supports server-controlled AI access. The mixed-initiative literature in Section 12 supports visible analyst control rather than autonomous UI operation.

**Verification and gate**

- [ ] Unit: malformed arguments, unknown tool, expired approval, changed state hash, unauthorized user, and excessive cost/time all fail before execution.
- [ ] Integration: successful read-only call writes a complete audit event; approved navigation/job writes approval and result; audit can be replayed to its artifact IDs.
- [ ] Security/E2E: prompts requesting shell/files/URLs/browser/control produce no call; navigation and job remain unchanged until an explicit current approval; cancellation works.
- [ ] Operational: rate limit, timeout, output-size, and daily-budget behaviours have tests and user-visible messages.
- [ ] Commit Phase D separately and stop for user approval before Phase E.

### 15.5 Phase E — cross-scenario ODD comparison

**Requirements:** R23 and R26–R27; supports evidence required by R25. **Dependencies:** a stable evidence bundle, capability-card status semantics, and approved read-only comparison tool. **State:** native run-level kNN boundary export exists; scenario manifests, archetypes, semantic alignment, and canonical features are new.

**Implementation sequence and files**

1. Add `app/analyzer/src/scenario_comparison/manifest.py`, `archetypes.py`, `canonical_features.py`, and `summary.py` (new package). Produce `scenario_manifest.json`, `scenario_archetype.yaml`, `cross_scenario_features.parquet`/CSV, and `cross_scenario_summary.json` in the registered processed-artifact directory.
2. Define the manifest schema: simulator/map/config versions and hashes, topology, maneuver/conflict class, actor roles/counts, native parameter names/units/ranges, coverage, outcome population, and source/status fields. An archetype rule must be explicit and versioned; it cannot be inferred solely from a file name.
3. Keep the existing native boundary exporter unchanged in meaning. Extend it only with links to manifest/archetype and labels for metric, sensitivity, sampling coverage, uncertainty, and `exploratory_native_boundary`. Never aggregate incompatible native vectors into a common distance calculation.
4. Build canonical features only when units/definitions match: topology/junction class, maneuver/conflict, actor roles/counts, relative speed/gap/minimum TTC/required deceleration/braking margin, outcome, capability status, missingness. Emit `not_comparable` reason codes for actor-count, unit, semantic, or population mismatch.
5. Add an Analyzer read endpoint/tool result and Dashboard linked native/canonical comparison views under the current Parameter Space area. The view identifies source population, dimensions, missingness, and selection link; it must visibly distinguish native plots from canonical comparative summaries.

**Research/design basis:** [ASAM OpenODD](https://www.asam.net/standards/detail/openodd/) supports a machine-readable representation of operational domain context. That supports versioned manifests and explicit alignment, but does **not** certify a boundary or justify claiming universality. NIST's [AI RMF](https://doi.org/10.6028/NIST.AI.100-1) supports documenting representative test populations and limitations; it motivates coverage/missingness disclosures.

**Verification and gate**

- [ ] Unit: same archetype/units produces canonical rows; different actor count, incompatible units, undefined maneuver, and missing source produce visible `not_comparable` results.
- [ ] Integration: native exporter output is byte/semantic compatible with before; new summary links it without changing its distance interpretation.
- [ ] UI/E2E: analyst can move from canonical row to its native source view and see dimensions, metric, population, coverage, and limitations.
- [ ] Claim check: generated text and UI reject “certified,” “universal,” and “the ODD boundary” without the `exploratory`/native-scope qualifier.
- [ ] Commit Phase E separately and stop for user approval before Phase F.

### 15.6 Phase F — evaluation, paper demonstrations, then voice

**Requirements:** R12, R15, R19–R20, R22, R25, plus final validation evidence for all R01–R27. **Dependencies:** Phase E artifacts and every prior gate. **State:** no fixed cross-provider evaluation corpus, design-rationale record, reproducible paper demos, collaboration study/proxy, or voice workflow exists.

**Implementation sequence and files**

1. Add versioned evaluation fixtures under `app/llm_pipeline/qa_checks/`: `agent_model_eval.json`, evidence bundles, expected scope/citation/prohibited-claim/tool-policy results, and a runner that logs provider/model/version/prompt hash/response/schema validity/latency/token/cost. Run Luna and Gemini on identical bundles; deterministic card results are held constant.
2. Add `docs/evaluation/interaction-pattern-decision-log.md` and `docs/evaluation/model-comparison.md` (new). Record adopted/rejected Tableau/Power BI/Looker patterns, evaluator protocol, cases, participant/proxy criteria, limitations, raw result locations, and version/date. Use external/VSCC/NHTSA material only as background, never as a claimed trial measurement.
3. Add three archived, reproducible demonstration packages under `docs/demos/`: (a) single collision evidence/capability limitation, (b) Replayer behaviour explanation and guided Q&A, (c) native-plus-canonical cross-scenario comparison. Each has input IDs/hashes, exact script, expected visual state, answer/evidence, limitation, and reset/replay command.
4. Measure task success, source/citation accuracy, unsupported-claim rate, strict tool validity, confirmation compliance, latency, cost, user correction burden, interruption burden, confidence/calibration, and correction/recovery. Predefine aggregation and failure thresholds before comparing models.
5. Only after text workflow passes, add `app/dashboard/src/app/api/analysis-agent/voice/route.ts` and a push-to-talk component. Voice creates a transcript and then invokes the **same** Phase-C router, Phase-D policy, plan/approval screen, audit record, and rate/cost controls; it has no independent action path.

**Research/design basis:** NIST [AI RMF 1.0](https://doi.org/10.6028/NIST.AI.100-1) calls for documented, repeatable test/evaluation/verification/validation with uncertainty and representative conditions. The visual-analytics references in Section 12 support evaluating the human–AI workflow, not merely language quality. Production-platform references in Section 14.3 are comparative interaction patterns; they are not evidence of automotive safety performance.

**Verification and final gate**

- [ ] Evaluation runner is deterministic/replayable, stores fixtures and evaluator version, and compares providers on the same evidence bundle.
- [ ] Reports show every listed metric and disaggregate unsupported claims/tool errors by request type; no default-model conclusion is drawn from price alone.
- [ ] A reviewer reproduces all three demos from archived artifacts without undocumented edits; each demo displays its limitation/status.
- [ ] Voice transcript, scope, citations, approval, and audit event exactly match the text safeguards; interruption, transcription failure, and declined approval have tests.
- [ ] Complete the R01–R27 trace with artifact/test links, obtain final user acceptance, and make no legal, certification, or universal-safety claim.

### 15.7 Phase order and mandatory human decisions

| Transition | Why it cannot be automated | Required user decision |
| --- | --- | --- |
| Current state -> Phase B | Phase A still lacks a real database-backed event/card round trip and final metadata linkage. | Approve Phase A closeout only after the listed evidence is reviewed. |
| Phase B -> Phase C | Annotation wording/placement changes the analysis interface and its evidence presentation. | Approve actor-local label vocabulary, visual density, and provisional-status treatment. |
| Phase C -> Phase D | Agent tools introduce operational authority and audit/retention choices. | Approve the exact allow-list, approval duration, cost/time caps, and data-retention policy. |
| Phase D -> Phase E | Archetype rules determine what may be compared across scenarios. | Approve archetype taxonomy and canonical feature definitions. |
| Phase E -> Phase F | Evaluation protocol and voice introduce study/consent, budget, and final-paper claims. | Approve test set, success thresholds, participant/proxy protocol, providers/budget, and whether to enable voice. |

No phase may advance because a UI looks plausible. The required artifacts, command/test evidence, status/provenance checks, and requirement trace must all be complete.
