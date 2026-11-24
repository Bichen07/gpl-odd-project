# Phase {A–F} — {purpose in one sentence}

**Status** · `planned | in_progress | awaiting_user_acceptance | complete | blocked` · Updated YYYY-MM-DD

**Scope** · R__ in scope · R__ deferred · [Implementation plan](1016-1020implement_plan.md)

## At a glance

- **Goal** · {What the user should be able to do or verify.}
- **Delivered** · {Two or three changes with direct links to the UI, API, or output.}
- **Verified** · {Actual test result and exact UI route or case. Separate browser, API, and unit evidence.}
- **Open / next** · {What remains unverified, blocked, or deferred, and what that means for the next phase.}

## What you need to check

| Action and entry point | Expected result and evidence |
| --- | --- |
| {Open the actual page, select the case, perform one operation.} | {State what should appear and where.} |

Keep this to one to three checks the user can perform now. Record completion and known issues separately.

- [ ] User check · {Entry point, action, and visible expected result.}
- [ ] Known issue or deferred work · {Impact and next action, or state that none is known.}
- [x] Verified item · {Use a checked box only after recording actual evidence.}

## Appendix — implementation evidence

**Baseline and design** · {Baseline commit, prior-phase inputs, and scope boundary. Summarize the chosen approach and one relevant alternative. Link to source evidence. Identify recorded, derived, configured, assumed, and unavailable data as applicable.}

| File or output | Change and reason |
| --- | --- |
| {Path or artifact index} | {Added, modified, renamed, deleted, or reverted. Group related paths when clear. For a deletion, include exact target, replacement, recovery, and approval when required.} |

| Verification | Command or link | Actual outcome |
| --- | --- | --- |
| {Unit / integration / UI / negative / regression} | {Reproducible command, case, artifact, or screenshot} | {Pass, fail, unavailable, or skipped with reason.} |

**Compatibility** · {When a format or UI changes, state which old inputs still work, how new and old readers coexist, and the test/rollback gate for retiring either path.}

**Artifact ownership** · {For each file, name the writer, reader, storage location, stable identity, and whether it is an original input, generated evidence, model output, or user interaction. Record any migration or verification of equivalence between sources.}

**Output verification** · {Verify a real producer and reader. For an indexed artifact, check schema, source identity, and hash. For a rebuild, record its exact destination, what was replaced or preserved, whether it can update a canonical remote reference, and whether a concurrent read can observe a partial run.}

**Handoff and gate** · {Requirement → output/test trace, limits, and what the next phase can read. When required checks pass, record the outcome and commit the phase separately before continuing. If a material decision or required check is open, state exactly what is needed and why it blocks the next phase. Routine reviewer checks may remain open.}

Update this record after meaningful changes. Keep failed or reverted attempts in the appendix only when they affect reproducibility or the next decision. Use links for lengthy logs and inventories. For a future phase, describe intended work under `planned`. Follow the phase gates in [§16 of the implementation plan](1016-1020implement_plan.md#16-mandatory-per-phase-record-and-user-verification-protocol).
