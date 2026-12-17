# Future work and conditions for reopening

[Roadmap](../Research_Roadmap.md) · [Historical motivations](../archive/Phase_A-F_History.md#original-requirements)

The [stage plan](../Implementation_Plan.md) distinguishes designing for missing information now from collecting new information later. Screening Batches 7, 8 and 9, checking an existing road boundary and representing unknown signal evidence belong in the core. Recovering a new recording source, conducting a signal experiment or publishing a new batch is conditional on the thesis claim.

Keep existing working features available. The items below are outside the critical path. Reopen one only if a named limitation of the primary review study requires it or a later project supplies the missing evidence.

| Extension | Why deferred | Smallest credible next test |
|---|---|---|
| Real perception, planner and actuator timing | Pose tracks cannot reveal actual detection, decision latency or actuator response | Capture one synchronized controller run with matched actors, an occlusion or absent detection and a known command. Compare timestamps across repeated runs before assuming a delay distribution. |
| Traffic lights, road markings and complex junctions | Reliable movement-to-signal binding and stop-line geometry are prerequisites | If available, use one isolated yellow-phase challenge with known and deliberately absent signal states. Verify received state, line crossing and stopping assumptions. [Feasibility protocol](../research/Scenario_Feasibility.md) |
| New scenario batches and Payload publication | Runtime identity, rights and a disposable environment remain open | Verify a local recording, replay and membership round trip. Require explicit authorization before publishing. |
| Automated allocation and broader traffic law | A dated insurance reference and a model's own rule do not supply independent legal truth | Obtain reviewed predicates, exceptions, applicable dates and expert-labeled cases including no-match examples. Separate statutory duty, insurance share and causal appraisal. |
| General avoidance planner, sketches and natural-language maneuvers | The review question can use existing alternatives. New strategies need model and map validation | Compare a bounded maneuver program with a matched responsive rerun. Include thin barriers, another actor, an uncertain trigger and post-contact horizon. Validate dynamics and feasibility before expanding search. |
| New clustering features and ODD boundary surfaces | Reusing outcomes or generated text can leak answers into discovery. Re-clustering does not add samples | Hold recordings fixed and test stability across seeds. Require compatible units, actor roles, map alignment and common parameter support before pooling runs. |
| ODD-constrained scenario generation, route-to-ODD and ADS version comparison | October 27 ideas require new ground truth and matched builds | Start with one audited route, reviewed attributes or paired software builds and the same scenario seeds. |
| Q&A expansion, agent tools, shared deployment and voice | These change interaction and consent requirements | First score evidence retrieval, refusal and stale context in existing text mode. Require bounded actions and user identity for shared sessions. Test voice transcription and scope separately. |
| Broad model ranking, tuning or full external crash datasets | Current examples are development cases. External reports have different labels and missingness | Change one model at fixed inputs only after the deterministic baseline. Pilot a few independently annotated CISS or NTSB cases for evidence availability. Keep them outside Taiwanese allocation scores. |

**What stays in scope.** The current Replayer, cluster explorer, existing counterfactuals, rule citations and source-aware Q&A can support the review tasks. A negative or inconclusive result remains reportable. No expansion is required to turn it into a positive result.
