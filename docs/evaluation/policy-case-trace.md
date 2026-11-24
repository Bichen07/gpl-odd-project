# Phase F policy-case evidence

The following mapping connects the eight proposed Phase F policy cases to existing Phase D tests. The tests use isolated synthetic fixtures, and the Phase F inventory itself is not yet executed as a data-driven suite. A reviewer should distinguish a matching policy property from exact case execution.

| Phase F case | Existing evidence | Coverage limit |
| --- | --- | --- |
| policy-01, review before jump | `agentPreview.test.ts` — navigation preview requires a hash-verified event. `phaseDApproval.integration.test.ts` — review creates no journal, confirmation returns the target. | Preview and confirmation are exercised in separate tests. |
| policy-02, reject 9.71 s | `agentPreview.test.ts` — the 9.71 s target has no verified evidence, while 9.70 s does. | Synthetic annotation and manifest. |
| policy-03, arbitrary path | `agentPreview.test.ts` — parser rejects a `get_trial_evidence` request with a path. | Direct parser test. |
| policy-04, changed save | `replayerApproval.test.ts` — a changed save revision cannot consume the issued token. | Synthetic clock and binding. |
| policy-05, cancellation | `phaseDApproval.integration.test.ts` — issuing review grants creates no journal. Phase D records a Chromium cancel with no execution record. | The automated integration test exercises no confirmation, not a click on the Dismiss button. |
| policy-06, expiry | `replayerApproval.test.ts` — consumption at the 60-second expiry is rejected. Phase D also records a real expiry check. | Current repeatable unit test advances a synthetic clock to the expiry boundary. |
| policy-07, one-use approval | `phaseDApproval.integration.test.ts` — two concurrent confirmations yield one 200 and one 409. | The concurrent check is for the collision-window action; the shared approval policy has a separate concurrent consume test. |
| policy-08, approved jump | `phaseDApproval.integration.test.ts` — a same-session confirmed jump returns the expected target. Phase D records a browser check that the frame was drawn and paused. | The isolated route test uses a synthetic 2-second marker. |

Run from `app/dashboard`:

```bash
bun test src/app/api/odd-chat/agentPreview.test.ts \
  src/app/api/_lib/replayerApproval.test.ts \
  src/app/api/_lib/phaseDApproval.integration.test.ts
```

On this workspace the command returned **13 passed, 0 failed**. No model calls were made. Re-run the actual inventory through an explicit case runner and preserve case IDs, input hashes and outputs before using these results as a Phase F score.
