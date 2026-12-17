# Payload Read-Only Inventory Audit

**Audit date:** 2026-10-27<br>
**Target:** `https://gpl-odd-payloadcms.chiu41.com`<br>
**Mode:** `metadata_only`<br>
**Authentication:** none used<br>
**Remote mutation:** none

## 1. What this audit did and did not do

The audit script sent one `GET /api/<collection>?limit=1&depth=0` request to
each non-user collection. It recorded only the HTTP status, document count,
pagination metadata, one sample ID, and sample field names. It did **not**:

- use a browser session, account, password, cookie, or API key;
- create, update, delete, or authenticate to Payload;
- download DAT, map, scenario, document, or media bytes;
- copy document values into this report; or
- query `Users`, because user records are not needed for research-data provenance.

The reusable command is:

```bash
python3 scripts/audit_payload_readonly.py \
  --output /tmp/payload-public-inventory-YYYY-MM-DD.json
```

The script performs `GET` only. Its default collection allow-list deliberately
excludes `Users`.

## 2. Public metadata inventory result

| Collection | HTTP | Documents | Evidence / important returned fields |
| --- | ---: | ---: | --- |
| `media` | 200 | 0 | no records |
| `esminiDats` | 200 | 13,097 | filename, filesize, MIME type, URL |
| `openDrives` | 200 | 2 | filename, filesize, URL |
| `openScenarios` | 200 | 19 | filename, filesize, URL |
| `documents` | 200 | 1,377 | filename, filesize, URL |
| `observations` | 200 | 2,576,271 | trial relation, `esminiSeconds`, ego kinematics, agent array, speed/steering command fields |
| `trials` | 200 | 12,381 | batch, ego, `esminiDat`, events, parameters, objectives |
| `batches` | 200 | 12 | scenario, session, sampling, egos, saved analysis |
| `samplings` | 200 | 1 | sampling steps |
| `scenarios` | 200 | 12 | OpenDRIVE/OpenSCENARIO relation, parameters, objectives, valid conditions |
| `sessions` | 200 | 4 | session name |
| `keyPerformanceIndicators` | 200 | 3 | name, rule, unit |
| `egos` | 200 | 2 | ego name |

This demonstrates that the deployed service currently exposes these collection
metadata endpoints without authentication. It does **not** demonstrate that every
uploaded file URL is readable: ESmini DAT download checks currently return HTTP 500.

### Targeted evidence-field check

- The public `Observations` schema and returned field shape contain simulator-state
  fields (time, ego/agent position, speed, acceleration, road/lane state, TTC/RSS,
  and `egoSpeedCmd`/`egoSteerCmd`). They do **not** contain a sensor-detection time,
  detection confidence, sensor frame/FOV, occlusion state, planner decision record,
  actuator-feedback timestamp, friction, grade, or run-bound vehicle capability.
- A metadata-only filename scan of all 1,377 public `Documents` found no filenames
  containing `ros`, `bag`, `sensor`, `detect`, `percept`, `plan`, `control`,
  `actuat`, or `telemetry`. This does not prove such logs are absent inside a ZIP or
  in external storage; it only rules out an obvious separately named public upload.
- Batch 8 has no persisted collision events, capability snapshots, or analysis
  artifacts across its 2,978 Trial documents. A different Trial can provide a
  different state trajectory, not the missing recorded evidence.

## 3. Meaning of “confirm all data”

An evidence-safe full review must remain staged. Fetching all 2.58 million
observations or every upload immediately is unnecessarily expensive and can stress
the production service.

| Audit level | Read-only action | Completion evidence | Current state |
| --- | --- | --- | --- |
| A — Metadata inventory | Counts, collection availability, field shape | This report plus generated JSON inventory | complete for 13 non-user collections |
| B — Referential integrity | Paginate IDs; check Trial→Batch/Ego/DAT and Observation→Trial references in bounded chunks | Counts of valid/missing relations; no record values in summary | not started |
| C — Upload availability | For each upload metadata record, perform a bounded HTTP availability check; hash only files explicitly selected for provenance | Available/missing/error counts, selected-file SHA-256 | blocked for ESmini DAT files: public file endpoint returns 500 |
| D — Case evidence audit | For a selected trial, retrieve only its observations and associated source files; compare actor/time fingerprints | status-labelled evidence bundle | `trial 12152` is `different_or_unverified` |
| E — Restricted collections | Use a dedicated read-only service account only if a justified research task needs protected records | Credential stored locally, access scope documented, no key in report | not requested; `Users` excluded |

## 4. Access and safety rules

1. Do not use an administrator password in a script or chat.
2. Do not give an administrator password or normal user API key to an audit script.
   In the current project source, any authenticated user passes `usersAccess`, which
   permits create/update/delete on many collections; it is **not** server-enforced
   read-only access.
3. If protected data later becomes necessary, first add a server-enforced auditor role
   with read-only collection policies, then use a dedicated auditor API key stored in
   a local ignored environment file. The client must still use `GET` only.
4. Do not audit `Users` unless a specific, authorised need exists; it is irrelevant
   to simulator-evidence provenance.
5. Keep binary uploads separate from metadata: a record with a URL is not proof that
   its bytes still exist or are retrievable.
6. Never merge local and remote trajectory artifacts merely because their batch, trial,
   or filename labels match; follow the source-identity gate in the implementation plan.

## 5. Recommended next audit actions

1. Ask the Payload deployment owner to restore the ESmini upload storage or provide
   a backup. The failing DAT endpoint affects at least two unrelated batch-8 files.
2. After restoration, complete Level C for the selected `trial 12152` file first,
   rather than hashing all 13,097 files.
3. If source identity is verified, run Level D for the selected collision case.
4. Only run Level B in pages/chunks and save aggregate counts; do not generate a
   giant duplicate export unless a research question needs it.
