from pathlib import Path

import pytest

from scenario_traffic import FrozenTrafficRefused, agent_control_markdown, control_records, filled_scenario, inspect_scenario


RECORDS = Path(__file__).resolve().parents[4] / "simulation/ros/.cache/scenario_search/records"


def write_scenario(tmp_path, body):
    path = tmp_path / "scenario_1.xosc"
    path.write_text(f"""<?xml version="1.0"?>
<OpenSCENARIO>
 <ParameterDeclarations>
  <ParameterDeclaration name="Speed" parameterType="double" value="4"/>
 </ParameterDeclarations>
 <Entities>
  <ScenarioObject name="Ego"/>
  <ScenarioObject name="Oncoming">{body}</ScenarioObject>
 </Entities>
 <Storyboard>
  <Story name="Main">
   <Act name="StartValidAct">
    <StartTrigger>
     <ConditionGroup>
      <Condition delay="0" conditionEdge="rising" name="Reach">
       <ByEntityCondition>
        <TriggeringEntities triggeringEntitiesRule="any"><EntityRef entityRef="Ego"/></TriggeringEntities>
        <EntityCondition>
         <ReachPositionCondition tolerance="3">
          <Position><WorldPosition x="-15" y="21"/></Position>
         </ReachPositionCondition>
        </EntityCondition>
       </ByEntityCondition>
      </Condition>
     </ConditionGroup>
    </StartTrigger>
   </Act>
   <Act name="Move">
    <ManeuverGroup>
     <Actors><EntityRef entityRef="Oncoming"/></Actors>
     <Maneuver name="MoveManeuver">
      <Event name="MoveEvent">
       <Action name="Speed">
        <PrivateAction><LongitudinalAction><SpeedAction>
         <SpeedActionTarget><AbsoluteTargetSpeed value="$Speed"/></SpeedActionTarget>
        </SpeedAction></LongitudinalAction></PrivateAction>
       </Action>
       <StartTrigger>
        <ConditionGroup>
         <Condition delay="2" name="AfterReach">
          <ByValueCondition>
           <StoryboardElementStateCondition storyboardElementType="act" storyboardElementRef="StartValidAct" state="runningState"/>
          </ByValueCondition>
         </Condition>
        </ConditionGroup>
       </StartTrigger>
      </Event>
     </Maneuver>
    </ManeuverGroup>
   </Act>
  </Story>
 </Storyboard>
</OpenSCENARIO>
""")
    return path


def ego_at_trigger(time):
    return {"Ego": [(0.0, 0.0, 0.0, 0, 0, 0.0, 0.0), (time, -15.0, 21.0, 0, 0, 0.0, 0.0)]}


def test_world_trigger_commits_when_ego_reaches_it_and_ignores_the_later_delay(tmp_path):
    script = inspect_scenario(write_scenario(tmp_path, ""), ego_at_trigger(4.0))
    assert script.earliest == 4.0


def test_reactive_controller_refuses_a_frozen_path(tmp_path):
    path = write_scenario(tmp_path, '<ObjectController><CatalogReference catalogName="ControllerCatalog" entryName="ACCController"/></ObjectController>')
    with pytest.raises(FrozenTrafficRefused, match="ACCController"):
        inspect_scenario(path, ego_at_trigger(4.0))


def test_follow_route_without_test_mode_refuses(tmp_path):
    path = write_scenario(tmp_path, '<ObjectController><CatalogReference catalogName="ControllerCatalog" entryName="followRoute"/></ObjectController>')
    with pytest.raises(FrozenTrafficRefused, match="test mode"):
        inspect_scenario(path, ego_at_trigger(4.0))


def test_control_record_marks_a_gap_triggered_lane_change_as_storyboard(tmp_path):
    path = tmp_path / "scenario_7.xosc"
    path.write_text("""<?xml version="1.0"?>
<OpenSCENARIO>
 <Entities>
  <ScenarioObject name="Ego">
   <ObjectController><CatalogReference catalogName="ControllerCatalog" entryName="externalController"/></ObjectController>
  </ScenarioObject>
  <ScenarioObject name="CutInVehicle"/>
  <ScenarioObject name="Parking"/>
 </Entities>
 <Storyboard><Story name="Main">
  <Act name="Cut">
   <ManeuverGroup name="CutIn">
    <Actors><EntityRef entityRef="CutInVehicle"/></Actors>
    <Maneuver name="Move"><Event name="CutInEvent">
     <Action name="CutInAction"><PrivateAction><LateralAction><LaneChangeAction>
      <LaneChangeTarget><RelativeTargetLane entityRef="Ego" value="0"/></LaneChangeTarget>
     </LaneChangeAction></LateralAction></PrivateAction></Action>
     <StartTrigger><ConditionGroup><Condition>
      <ByEntityCondition><EntityCondition>
       <RelativeDistanceCondition entityRef="Ego" value="$dx0" rule="lessThan" relativeDistanceType="longitudinal"/>
      </EntityCondition></ByEntityCondition>
     </Condition></ConditionGroup></StartTrigger>
    </Event></Maneuver>
   </ManeuverGroup>
  </Act>
 </Story></Storyboard>
</OpenSCENARIO>
""")
    rows = {name: (status, detail) for name, status, detail in control_records(path)}
    assert rows["Ego"][0] == "closed_loop"
    assert rows["CutInVehicle"][0] == "storyboard"
    assert "gap to another vehicle" in rows["CutInVehicle"][1]
    assert "$dx0" in rows["CutInVehicle"][1]
    assert rows["Parking"][0] == "stationary"


def test_missing_scenario_keeps_ego_closed_loop_and_marks_other_agents_unknown(tmp_path):
    trial = tmp_path / "trial"
    (trial / "raw").mkdir(parents=True)
    (trial / "raw" / "cluster.json").write_text(
        '{"recording": {"trial_index": 1328}, "scene": {"agents": ['
        '{"name": "Ego"}, {"name": "CuttingIn"}, {"name": "Parking"}]}}',
        encoding="utf-8",
    )
    text = agent_control_markdown(trial, records_dir=tmp_path)
    assert "Ego: `closed_loop`" in text
    assert "CuttingIn: `unknown`" in text
    assert "Parking: `unknown`" in text


def test_missing_filled_scenario_refuses():
    with pytest.raises(FrozenTrafficRefused, match="scenario_2902.xosc"):
        filled_scenario(RECORDS, "esmini_9_2902.csv")


def test_saved_oncoming_scenario_uses_the_world_trigger_not_a_later_sampling_point():
    path = RECORDS / "scenario_555.xosc"
    if not path.is_file():
        pytest.skip("filled scenario 555 is not in this workspace")
    samples = {"Ego": [(1.0, 243.43, 19.62, 0, 0, 0.0, 0.0), (4.0, -15.0, 21.0, 0, 0, 0.0, 0.0)]}
    assert inspect_scenario(path, samples).earliest == 4.0


def test_saved_blocking_scenario_commits_on_the_lane_trigger_that_starts_traffic():
    path = RECORDS / "scenario_1380.xosc"
    if not path.is_file():
        pytest.skip("filled scenario 1380 is not in this workspace")
    samples = {"Ego": [
        (1.0, 243.43, 19.62, 0, 0, 0.0, 0.0),
        (6.0, 0.0, 0.0, 92, -1, 0.0, 0.0),
    ]}
    assert inspect_scenario(path, samples).earliest == 6.0
