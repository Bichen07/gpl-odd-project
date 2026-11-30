# Phase A evidence inputs — prototype

The accepted local Phase A remains separate from this in-progress extension. The current reader does **not** calculate recorded-response timing or validate real ADS logs end-to-end. An event's producer, association and run identity must be independently audited; a hash verifies bytes, not truth. Never substitute simulator ground truth for perception output.

The existing `conditional-profile/v1` and `perception-profile/v1` formats remain supported by `phase_a_inputs.normalize_profile`; their original hashes and values are preserved. Only `conditional-profile/v1` is accepted by the existing counterfactual calculator. The demonstration profile's 120°, 40 m, 0.5/1 s and vehicle dimensions are assumptions.

For the experimental event reader, place both files in an evidence directory under `results/`. The following are **synthetic examples**, not evidence for trial 12152. Replace hashes with the actual SHA-256 values of the files. A sensor event is accepted only when the producing system is a perception pipeline and an actor-track association is explicitly provided. Independent verification of that association is still required.

`manifest.yaml`:

```yaml
schema_version: phase-a-evidence-manifest/v1
run_id: synthetic-run
trial_id: '123'
timebase: {id: simulation-clock, unit: s}
coordinate_frame: {id: map, length_unit: m, heading_unit: rad}
trajectory_sha256: '<sha256 of selected trajectory.csv>'
perception_events:
  path: events.jsonl
  sha256: '<sha256 of events.jsonl>'
actor_associations:
  path: association.json
  sha256: '<sha256 of association.json>'
```

`association.json`:

```json
{"schema_version":"actor-associations/v1","run_id":"synthetic-run","associations":[{"track_id":"track-1","actor_id":"1","source":"synthetic mapping fixture","method":"synthetic fixture"}]}
```

`events.jsonl` (one JSON object per line):

```json
{"schema_version":"perception-event/v1","run_id":"synthetic-run","sensor_id":"camera-1","event_type":"detection","capture_time_s":1.0,"detection_time_s":1.1,"clock":"simulation-clock","frame":"map","track_id":"track-1","actor_id":"1","association":"verified","association_source":"synthetic association fixture","producer":"synthetic test","source":"synthetic event fixture","source_kind":"perception_pipeline","status":"recorded"}
```

Pass the manifest with `--evidence-manifest` and `--run-id` to the existing `scripts/build_conditional_analysis.py` command documented in PhaseA.md. The new output path must not already exist. `external_evidence.first_detection` contains the event or an unavailable reason; the existing first-detection field and assumed calculations remain independent. The existing Dashboard and medoid readers do not expose the new field yet.

Not implemented: generic sensor profile/mount contract, source-bound association validation, event clock conversion, planner/control/actuator events, static and moving occlusion coverage, and status-aware measured-response calculations. Partial geometry remains unavailable. Future ADS data needs an adapter and validation against its actual producer and message format.
