# Phase D — Approved analysis tools

**Status** · `planned` · Entry gate: Phase C verification and separate commit.

## Implementation and verification

- [ ] Implement the typed tool catalogue and server policy. Deny unknown tools, arbitrary paths, and state-changing calls without approval.
- [ ] Show proposal, inputs, cost, state hash, and approval. Verify cancellation and stale approvals leave Dashboard and job state unchanged.
- [ ] Test valid execution, invalid parameters, denial, replay prevention, and audit records.

## User acceptance

- [ ] Open one proposal and cancel it. Confirm no operation runs.
- [ ] Approve one bounded operation and inspect its audit result.

## Known limits

- [ ] Tool allow-list, retention, and time/cost budget remain Phase D decisions.
