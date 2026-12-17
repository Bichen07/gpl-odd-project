# Signals, public maps, and a new simulation

Notes for the 2026-12-15 meeting question: can a signalized intersection, including a yellow light, sit in this project, and what happens if a new OpenDRIVE map and OpenSCENARIO file arrive. This file records the search. It does not change the simulator or the analysis prompts.

The short answer is that a signal can be covered when three things are known at the same instant: the lamp state, the distance to the stop line, and the vehicle’s speed. A classic one-vehicle approach is the first case. A case with a leader, a turn, a pedestrian, or a short yellow is the same test with extra constraints. The current liability trials do not carry a signal clock, so they stay unsignalized until a scenario records that clock.

## What this repository already has

`simulation/README.md` is the 2022 closed-loop note. It starts the `sdc-docker` image, builds `mmsl_simulation` with `catkin_make`, then runs `simulation_adv` and `sdc` as two ROS launches. That path drives the ITRI stack inside the container. It does not, by itself, describe how to drop in a new `.xodr` and `.xosc`.

The maps used by the scenario package are already on disk:

| File | Role |
|---|---|
| `simulation/ros/src/scenario/data/resources/xodr/hct_6.xodr` | HCT network. It already contains dynamic three-lamp signals (`dynamic="yes"`, `country="OpenDRIVE"`, `type="1000001"`), for example signal ids 1274, 1259, 1261, 1258. |
| `hct_logistic.xodr`, `hct_4.xodr`, `hct_2.xodr` | Other HCT variants in the same folder. |
| `simulation/ros/src/scenario/data/itri/xodr/itri/hct_6.xodr` | ITRI copy of the HCT map. |
| `simulation/ros/src/esmini/resources/xodr` and `xosc` | esmini’s own examples: straight roads, junctions, cut-in, ALKS, pedestrian, swarm. |

`scenario/data/scenario_config_hct.json` already names signalized simulators beside the unsignalized ones:

- `hct_07_signalized_straight_going_simulator`
- `hct_08_signalized_right_turning_simulator`
- `hct_09_signalized_left_turning_simulator`
- `hct_12_traffic_light_flashing_simulator`

The liability trials in current use (7021, 7342, 8036, 11992) are the unsignalized logistic encounters: CuttingIn, Parking, and Ego. They do not test a yellow onset.

ITRI’s own scenario note is `simulation/ros/src/scenario/data/itri/xosc/itri/README.md`. A file is checked with:

```bash
rosrun esmini esmini --osc /resources/xosc/itri/hct_xx.xosc --window 0 0 1200 800
```

Those `hct_00`–`hct_06` files are tied to CETRAN scenario categories and to `hct_6.xodr`.

A second, newer path is the SUMO co-simulation note `simulation/ros/src/sumo_cosimulation/doc/start_a_new_map_instruction.md`. It converts an OpenDRIVE file with `netconvert`, repairs junctions in `netedit`, then builds demand. That path produces SUMO traffic on a new map. It does not write the filled esmini `.xosc` the avoidability replayer reads.

## How a yellow light is judged

Two different “dilemma zones” are in the literature. They answer different questions, and both can apply to one approach.

### Type I: the vehicle cannot both stop and clear

Gazis, Herman, and Maradudin, “The Problem of the Amber Signal Light in Traffic Flow,” *Operations Research* 8(1), 1960. Reviewed by Liu, Herman, and Gazis, *Transportation Research Part A*, 1996.

At the instant yellow begins, the vehicle is a distance `x` from the stop line, at speed `v0`.

- Stop is comfortable only when the remaining distance after a reaction lag `δ` is at least the braking distance. The critical stopping distance is `xc = v0·δ + v0² / (2a)`, with a comfortable deceleration near `0.3 g` (about `3 m/s²`, historically `10 ft/s²`).
- Clear before red, without relying on extra acceleration, needs the yellow duration `τ` and the distance through the intersection. With intersection width plus vehicle length `W = w + L`, the farthest distance that can still clear at constant speed is on the order of `x0 = v0·τ − W`.
- If `x0 < x < xc`, the driver can neither stop comfortably nor clear before red. That interval is the Type I dilemma zone. Its length is `D = v0(δ − τ) + v0²/(2a) + W`.
- Setting `D = 0` gives the shortest yellow that removes the zone for a chosen speed: `τmin = δ + v0/(2a) + W/v0`.

A go decision is the one that is still inside the clear-before-red distance. A stop decision is the one that is outside `xc`. Inside the Type I zone, neither choice is clean: accelerating may pass the speed limit, and braking harder than `a` is the uncomfortable or late stop. The project’s avoidance grid already uses brake rates of 1.5, 2.5, and 3.5 m/s². Those rates are the natural `a` values for this check. They are not a new law.

### Type II: both choices are possible, and drivers disagree

Parsonson and others (Southern Section ITE, 1974) and Zegeer (Kentucky, about 2,100 observed responses, 1978) define an option zone, also called an indecision zone. It is the stretch where the chance a driver stops, given yellow, falls from about 90% to about 10%. Time-based summaries put that stretch at roughly 5.5 s to 2.5 s of travel time before the stop line (NCHRP 03-95; *Traffic Control Systems Handbook*). This zone exists at every yellow onset, even when the yellow is long enough to remove the Type I zone. It is a behavior fact, not a proof that the timing is illegal.

For a simulation, Type I says whether a stop or a go is physically available. Type II says that, between those bounds, a recorded brake and a recorded acceleration can both be ordinary driver behavior. A liability sentence should not treat one of them as the only correct response unless the timing, the stop line, and the speed put the vehicle clearly outside the option zone.

### Taiwan timing, which sets the yellow the scenario should use

道路交通標誌標線號誌設置規則第 231 條, and the Taipei signal FAQ (updated 2025-02-07):

| Speed limit | Yellow |
|---|---|
| 50 km/h or below | 3 s |
| 51–60 km/h | 4 s |
| 61 km/h or above | 5 s |

After yellow, the rule requires at least 1 s of all-red. For through traffic the all-red is computed from `(W + L) / V`, with `L` taken as 6 m and `V` the speed limit, and it should not be shorter than half of that value. When pedestrians are present, `W` is replaced by the distance to the far crosswalk. A circular yellow warns that red is about to take the right of way. It is not itself a “must accelerate” or “must brake” lamp.

A scenario that claims a Taiwan intersection should use this yellow and all-red, then apply the Type I test at the recorded speed. A 3 s yellow at 50 km/h (13.9 m/s), with `δ = 1 s` and `a = 3 m/s²`, has `xc ≈ 13.9 + 32 ≈ 46 m`. Clearing depends on the intersection width. If the stop line is much closer than `xc` and the far side is still reachable before red, the go is the available act. If the vehicle is well beyond `xc`, the stop is the available act. Between them, report the zone instead of a single correct pedal.

### What a classic case and a complex case need

A classic case is one approach, one vehicle, no leader, a known stop line, and a yellow that starts at a known time. The output is one of three labels: stop is available, go is available, or the vehicle is in the Type I zone. The Type II band can be drawn on the same approach as context.

A complex case adds one constraint at a time, and the same test still applies:

- A slower leader in front removes the go even when the signal math would allow it.
- A pedestrian in the crosswalk, or an all-red that is already running, removes the go.
- A permitted turn must clear the turn path, not only the stop line. `W` becomes the path length through the junction.
- A flashing yellow (the project’s `hct_12`) is a warning to slow and look, not a timed clearance interval. It should not use the Type I formula.
- An arrow green beside a circular red allows only the arrow movement. The circular yellow formula does not describe that lamp.

The current phase language (brake, hold, accelerate, lane change) can express the pedal choice. It cannot see the lamp until the scenario stores the phase and the stop-line distance. Those two fields are the addition a signalized trial needs. The liability catalog in use is for unsignalized same-direction contacts. A signal case needs its own rule row and should not be forced into the CuttingIn rows.

## Signals in OpenDRIVE and OpenSCENARIO

ASAM splits the static lamp from the changing state.

- OpenDRIVE places the signal on a road: `id`, `s`, `t`, `dynamic="yes"`, `country`, `type`, `subtype`. For a three-lamp vehicle head, esmini expects `country="OpenDRIVE"` and a type such as `1000001`. `hct_6.xodr` already uses that type.
- OpenSCENARIO XML 1.4 describes cycles with `TrafficSignalController` phases (`stop`, `go`, `attention`) and can set one lamp with `TrafficSignalStateAction` (`name` = the OpenDRIVE signal id, `state` = `on;off;off` from top lamp to bottom). The ASAM example is an X-junction: https://publications.pages.asam.net/standards/ASAM_OpenSCENARIO/ASAM_OpenSCENARIO_XML/v1.4.0/10_scenario_creation/10_10_traffic_signal.html

esmini’s coverage is narrower than the standard. From esmini 2.56.0, `TrafficSignalStateAction` and `TrafficSignalStateCondition` work, with states `off`, `on`, `flashing`, and a few others (https://esmini.github.io/scenario-features.html). The reader warns that `TrafficSignalControllerAction` is not supported yet, and `RoadNetwork/TrafficSignals` is marked unsupported in `osc_coverage.txt`. For an esmini run, put the lamp in the `.xodr` and change it with timed `TrafficSignalStateAction` events. A full controller phase list is the ASAM form, and it is the form to keep if the file later moves to another simulator. It is not a reliable cycle inside current esmini.

## Public OpenDRIVE and OpenSCENARIO that can be reused

These are files or generators, not a promise that they load in the ITRI docker image.

| Source | What it is | License / access | Fit |
|---|---|---|---|
| [esmini resources](https://github.com/esmini/esmini/tree/master/resources) | Small `.xodr` and `.xosc`: cut-in, ALKS, pedestrian, junctions. Copies already sit under `simulation/ros/src/esmini/resources`. | Project license of esmini | Fastest classic cases. Few real signals. |
| [pyoscx/scenariogeneration](https://github.com/pyoscx/scenariogeneration) | Python writer for OpenSCENARIO (through 1.3) and basic OpenDRIVE 1.7, including signals. Can launch esmini. | Open source, not an official ASAM implementation | Best way to author a new logical scenario and a simple junction. |
| [ASAM OpenX examples](https://www.asam.net/standards/asam-openx-example-repository/) | Official examples across OpenDRIVE, OpenSCENARIO XML, and OpenSCENARIO DSL. | ASAM download | Reference for a signal controller, not a Taiwan map. |
| [openMSL ALKS scenarios](https://github.com/openMSL/sl-3-1-osc-alks-scenarios) | 15 parameterized UN R157 lane-keeping scenarios in OpenSCENARIO XML 1.3 and OpenDRIVE 1.8. esmini is the stated runner. | Repository license | Highway classic cases: cut-in, cut-out, decelerating lead. No urban yellow. |
| [Vector OSC-NCAP](https://github.com/vectorgrp/OSC-NCAP-scenarios) | Euro NCAP active-safety scenarios. Roads generated with scenariogeneration. | MPL-2.0 | Straight-road ADAS cases. |
| [CARLA content](https://bitbucket.org/carla-simulator/carla-content) | Town01–Town10 `.xodr` under `Maps/OpenDrive`, Town11–Town15 under each town’s `OpenDrive` folder. Git LFS. | CARLA content terms | Urban maps with junctions. Needs conversion before esmini, and the 3D scene is Unreal, not the HCT models. |
| [inD, highD, rounD, exiD, uniD](https://levelxdata.com/ind-dataset/) | Drone trajectories plus OpenDRIVE and Lanelet2. inD is intersections. | Free for academic use after a request. Commercial use is separate. | Real intersection motion. Not a ready `.xosc` for every track. |
| [CommonRoad](https://commonroad.in.tum.de/scenarios/) | Scenario XML from NGSIM, simulation, and hand-authored cases. A converter imports highD, inD, rounD, exiD, INTERACTION, and others. | Dataset terms | Planning benchmarks. The native file is CommonRoad XML, not `.xosc`. |
| [DLR Highway Traffic](https://zenodo.org/records/14811064) | 10 hours of highway trajectories (2024-10-07) plus weather, and example `.xosc` / `.xodr` run in esmini. Version 1.2.0 is about 17 GB. | CC BY-NC-SA 4.0 | Real highway, one example scenario file. |
| [DriveInsight](https://github.com/Drive1nsight/driveinsightD) | CCTV intersections converted to `.xosc` and `.xodr`, with an esmini setup script (esmini 2.35.0 in the public note). | Public subset; more footage by request. | Closest public “real video to OpenSCENARIO” set. Check the license before copying files into this repo. |

Waymo Open Motion, nuPlan, and nuScenes are useful trajectory sets. Their native maps are not OpenDRIVE, so they are not a drop-in `.xodr` for esmini.

## How to make a new simulation, and where to store it

Two stacks exist. Use the one that matches the question.

### A. Closed-loop ITRI stack (the senior README)

This is `simulation/README.md`: Docker image, `catkin_make` in `/project/mmsl_simulation`, then `roslaunch simulation_adv run.launch` and `roslaunch sdc run.launch`. A new map enters as an OpenDRIVE file the scenario node already knows how to load, plus a scenario id in a JSON config such as `scenario_config_hct.json` (`map`, `route`, `openscenario_template`). The template path in that file is a container path, `/project/mmsl_simulation/src/scenario/openscenario/xosc/...`. The host folder mounted there is `simulation/ros`.

Search runs are described in `simulation/ros/src/scenario_search/README.md`: pick a grid or random iterator, set ranges in the JSON, launch `scenario_search` and `sdc`. The old filled scenario files used by later tools were expected under the scenario-search records cache as `scenario_{index}.xosc`. Many of those files are absent in this workspace, which is why some avoidability trials refuse a missing scenario.

Store a closed-loop run as a directory, not as an edited copy of `hct_6.xodr`:

```text
simulation/runs/<date>-<map-name>/
  map/<name>.xodr
  scenario/<name>.xosc
  config/<name>.json
  logs/<trial-id>.bag or .csv
  NOTES.md          # yellow onset time, stop-line road/s, speed limit, seed
```

Record the sha256 of the `.xodr` and the `.xosc` next to the log. The avoidability cache already hashes scenario bytes; a new map that is quietly overwritten will make old trials look like a different road.

### B. esmini-only scenario (no ITRI controller)

1. Put the `.xodr` under `simulation/ros/src/scenario/data/resources/xodr/` with a new file name.
2. Write a `.xosc` whose `RoadNetwork/LogicFile` points at that `.xodr`. For a signal, add timed `TrafficSignalStateAction` entries whose `name` is the OpenDRIVE signal `id`.
3. Run esmini the way the ITRI note does: `esmini --osc <file>`. `scenariogeneration` can write the pair and call esmini.
4. Keep the source `.xosc` as the template. Keep each concrete run, with its parameter values, under `simulation/runs/` as above.

### C. SUMO traffic on a new map

Follow `start_a_new_map_instruction.md`: `netconvert --opendrive <file>.xodr -o <name>.net.xml`, repair connections in `netedit`, then a turn file and routes. Store the `.xodr`, the repaired `.net.xml`, and the route file together. This produces traffic demand. It does not replace the esmini scenario the dashboard’s avoidability check reads.

### What a new map does not automatically do

The dashboard’s lane-follow integrator reads `semantic-maps/data/hct_logistic/driving_area.json` and the HCT OpenDRIVE lane centers. A Town or an inD map will draw in esmini and still be invisible to that integrator until a driving-area extract and a lane-center table exist for it. Treat “esmini plays the file” and “the replayer can score a described maneuver on it” as two separate steps.

## Suggested first signal case

Use `hct_6.xodr`, which already has `type="1000001"` heads. One straight approach, one vehicle, yellow onset at a recorded time, 3 s yellow and at least 1 s all-red if the approach is at or below 50 km/h. Log the stop-line `s`, the speed, and the lamp state. Label the instant with the Type I test, and mark the 2.5–5.5 s band as the Type II context. Add a lead vehicle only after that single-vehicle case replays in esmini. The signalized names `hct_07`, `hct_08`, and `hct_09` in `scenario_config_hct.json` are the existing slots for that work.

## Sources

- Gazis, Herman, and Maradudin, *Operations Research* 8(1), 1960. https://pubsonline.informs.org/doi/10.1287/opre.8.1.112
- Liu, Herman, and Gazis, review of the yellow interval, *Transportation Research Part A*, 1996.
- Zegeer, Kentucky dilemma-zone measurements, 1978, summarized in NCHRP 03-95: https://onlinepubs.trb.org/onlinepubs/nchrp/docs/NCHRP03-95_FR.pdf
- Parsonson, “Signalization of High-Speed, Isolated Intersections,” *Transportation Research Record* 681, 1978.
- 道路交通標誌標線號誌設置規則第 231 條: https://law.moj.gov.tw/LawClass/LawSingle.aspx?flno=231&pcode=K0040014
- Taipei signal timing FAQ: https://bote.gov.taipei/News_Content.aspx?n=20A2BA930381C524&s=C796F047EFED8F61
- ASAM OpenSCENARIO XML 1.4, traffic signals: https://publications.pages.asam.net/standards/ASAM_OpenSCENARIO/ASAM_OpenSCENARIO_XML/v1.4.0/10_scenario_creation/10_10_traffic_signal.html
- esmini scenario features: https://esmini.github.io/scenario-features.html
- scenariogeneration: https://github.com/pyoscx/scenariogeneration
- ALKS scenarios: https://github.com/openMSL/sl-3-1-osc-alks-scenarios
- Euro NCAP OpenSCENARIO: https://github.com/vectorgrp/OSC-NCAP-scenarios
- inD and related maps: https://levelxdata.com/ind-dataset/
- DLR Highway Traffic: https://zenodo.org/records/14811064
- DriveInsight: https://github.com/Drive1nsight/driveinsightD
- CommonRoad scenarios: https://commonroad.in.tum.de/scenarios/
