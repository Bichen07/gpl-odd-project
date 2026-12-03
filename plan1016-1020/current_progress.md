# Current progress

Read this page first. Each phase file has the identities, hashes, and remaining checks. The [implementation plan](1016-1020implement_plan.md) is the design. The [meeting record](1016-1020meeting.md) is the original requirements.

## What this project is

The Dashboard explores archived autonomous-driving simulations. The Analyzer writes deterministic evidence. The Replayer shows which actor did what, and Q&A may explain only that evidence. A lab-only confirm click can seek the replay, download a Markdown report, or calculate one collision window. Case Study 2 and 3 can be compared, but their speed ranges do not overlap, so they do not form one ODD boundary.

Nothing here is a legal fault finding, a certification, or proof that the vehicle detected another actor.

```text
archived trial
  -> Analyzer: action, capability, visibility, annotations
  -> Dashboard: Heatmap, Parameter Space, Replayer, Q&A
  -> optional confirmed action: seek, report, or collision window
```

Payload stores trial rows and uploaded saves. The Batch 8 archive used for evidence is not the same run as the remote Payload Trial 12152. Do not write the local card onto that remote row.

## Phase status

| Phase | Accepted result | Still open |
| --- | --- | --- |
| [A · Single case](PhaseA.md) | Trial 12152, `6_cluster_s=0.5947`, cluster 1. CuttingIn contact **derived** at 14.64 s. Ego speed **derived** 2.419 m/s. Verdict `insufficient_data`. Commit `29098fa`. | Editable assumed profiles use the selected trial’s Replayer motion. The indexed Trial 12152 check evaluated 12 settings. Recorded perception and occlusion remain unavailable. See the [whole-trial assessment](PhaseA.md#whole-trial-assessment). |
| [B · Replayer](PhaseB.md) | Accepted 2026-11-09, commit `5043b30`. C0 Trial 8026 at 9.70 s: CuttingIn **4.45 m**, **2.25 s**, `derived`. Chromium also opened Trial 12152 from the [six-cluster Payload save](PhaseB.md#six-cluster-collision-check). | Full-motion playback on the laptop remains a separate check. |
| [C · Q&A](PhaseC.md) | Commit `d676eec`. Questions can use the selected trial, actor, and playhead. Five scopes. Missing evidence stays missing. | Laptop recheck. Live Gemini and model comparison are Phase F. |
| [D · Approved tools](PhaseD.md) | Commit `9b89103`. Confirm click for seek, Markdown report, or one collision window. Zero model calls. 60-second, one-use, same browser. | Laptop checks. Shared deployment needs a real user identity. |
| [E · Cross-scenario](PhaseE.md) | Commit `89cfdf9`. Case Study 2/3, output `v2`. 6,849 trials. Batch 8 speed about 2–4 m/s; Batch 9 about 7–14 m/s. Every pair is `not_comparable`. | Optional laptop look. Batch 7 is excluded because its delay unit conflicts. |
| [F · Evaluation](PhaseF.md) | 40-case inventory and 32 identical model bundles prepared. Three demo drafts exist. | No paid model run, no human scores, no voice. |

## How to check

On the lab machine, from `app/dashboard`:

```bash
bun run dev --hostname 127.0.0.1
```

If a Dashboard is already running in this checkout, use it. Two Next.js servers share `.next` and can interfere. On the laptop:

```bash
ssh -N -L 127.0.0.1:13000:127.0.0.1:3000 YOUR_SSH_TARGET
```

Open [Batch 8](http://127.0.0.1:13000/batch/8). These four checks need no API key. Approval checks need the `GPL_REPLAYER_APPROVAL_ENABLED=1` startup in the [README](../README.md#option-a--development-mode-default-laptop-workflow).

| Check | What to do | What you should see |
| --- | --- | --- |
| Cross-scenario | [Batch 8 cross-scenario](http://127.0.0.1:13000/batch/8?section=cross-scenario) | Two populations, disjoint speeds, `no_common_speed_support`. No combined boundary. |
| Replayer | Saves → **lab_casestudy3-3.zip** → `3_cluster_s=0.8032` → **C0: Pass First Safe** → 9.70 s | CuttingIn card: 4.45 m, 2.25 s, `derived`. Wait for motion before Play. |
| Question | Right-click → **Ask about this moment** → `What was the selected actor doing here?` | Project evidence, Trial 8026, and a limit that detection is unknown. |
| Jump | Only Trial 8026 selected, paused, `Jump to 9.70 s` | Cancel does nothing. Confirm moves the clock to 9.700 s. `9.71 s` has no marker. |

## Where the data lives

| Data | Location |
| --- | --- |
| Case Study 3 archive | Research inputs under `data/paper_casestudies/case3/`. The verified motion ZIP still serves eligible Payload saves. |
| Payload saves | Document 208 is `lab_casestudy3-3.zip`. Document 210 is its uniqueness cache. **Manage saves** shows the cache. |
| Trial evidence | `results/batch8/<run>/clusterN/`. `raw/` is motion, `processed/` is deterministic evidence, `output/` is generated explanation. |
| Accepted card | `results/batch8/6_cluster_s=0.5947/cluster1/trial_12152/processed/capability.yaml` |
| Comparison | `results/scenario_comparisons/case2-case3-v2/`. The API does not serve `v1`. |
| Native ODD export | `<run>/odd/input`, `odd/output`, `odd/snapshots` |
| Approvals | `results/.agent-audit/{replayer,evidence-report,collision-window}/`, kept 7 days |
| Model keys | Page memory only. Do not put `OPENAI_API_KEY` in the tracked Dashboard `.env`. |

## Do not treat these as finished

- Conditional profiles, including the 0.5 s and 1.0 s FOV assumptions. They are labelled assumptions. The other actor is already inside the assumed view at the first frame, so the entry time is left-censored. This is not a detection and not an avoidability result.
- Perception, response delay, actual braking limit, friction, grade, and legal responsibility. The accepted card leaves them `unavailable` or `insufficient_data`.
- A combined or certified ODD boundary. Batch 8 and 9 have no shared speed support. Batch 7 is not enrolled.
- Phase F provider scores, usability measurements, and voice.
- The laptop walkthrough for full-motion playback and the separate Trial 12152 Conversation demo.

## Status words

`recorded` was stored by the producing system. `derived` was recomputed from named inputs. `configured` was bound to a captured run configuration. `assumed` is a replaceable sensitivity value and cannot change the primary verdict. `unavailable` is absent. A number shown in the UI or sent to a model needs one of these labels.
