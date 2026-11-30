import copy
import hashlib
import json
from pathlib import Path
import pytest
import yaml
from phase_a_inputs import load_manifest, normalize_profile

PROFILE = Path(__file__).resolve().parents[2] / 'config/conditional_profiles/demonstration.yaml'

def test_existing_profile_adapter():
    p = yaml.safe_load(PROFILE.read_text())
    result = normalize_profile(p)
    assert result['visibility']['far_range_m']['status'] == 'assumed'
    assert len(result['profile_sha256']) == 64

def fixture(tmp_path):
    trajectory = tmp_path / 'trajectory.csv'
    trajectory.write_text('fixture')
    event = {'schema_version':'perception-event/v1', 'run_id':'r1', 'sensor_id':'s1',
             'event_type':'detection', 'capture_time_s':1.0, 'detection_time_s':1.1,
             'clock':'simulation-clock', 'track_id':'t1', 'actor_id':'1',
             'association':'verified', 'association_source':'mapping.json', 'frame':'map',
             'status':'recorded', 'source_kind':'perception_pipeline', 'source':'fixture', 'producer':'test'}
    events = tmp_path / 'events.jsonl'
    events.write_text(json.dumps(event)+'\n')
    digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    association = tmp_path / 'association.json'
    association.write_text(json.dumps({'schema_version':'actor-associations/v1','run_id':'r1',
        'associations':[{'track_id':'t1','actor_id':'1','source':'synthetic fixture','method':'fixture mapping'}]}))
    manifest = {'schema_version':'phase-a-evidence-manifest/v1', 'run_id':'r1', 'trial_id':'12152',
      'timebase':{'id':'simulation-clock','unit':'s'}, 'coordinate_frame':{'id':'map','length_unit':'m','heading_unit':'rad'},
      'trajectory_sha256':digest(trajectory), 'perception_events':{'path':'events.jsonl','sha256':digest(events)},
      'actor_associations':{'path':'association.json','sha256':digest(association)}}
    path = tmp_path/'manifest.yaml'
    def save(e=event, m=manifest):
        events.write_text(json.dumps(e)+'\n')
        m['perception_events']['sha256']=digest(events)
        path.write_text(yaml.safe_dump(m))
    save()
    return trajectory, event, manifest, path, save

def test_verified_detection_and_missing_association(tmp_path):
    trajectory, event, manifest, path, save = fixture(tmp_path)
    get = lambda: load_manifest(path,run_id='r1',trial_id='12152',target_actor='1',trajectory_path=trajectory)
    assert get()['first_detection']['time_s'] == 1.1
    event['association']='unknown'; save()
    assert get()['first_detection']['status'] == 'unavailable'
    event['association']='verified'; manifest.pop('actor_associations'); save()
    assert get()['first_detection']['status'] == 'unavailable'

def test_rejects_wrong_identity_tampering_and_ground_truth(tmp_path):
    trajectory, event, manifest, path, save = fixture(tmp_path)
    def get(): return load_manifest(path,run_id='r1',trial_id='12152',target_actor='1',trajectory_path=trajectory)
    event['source_kind']='simulator_ground_truth'; save()
    with pytest.raises(ValueError): get()
    event['source_kind']='perception_pipeline'; event['clock']='wall-clock'; save()
    with pytest.raises(ValueError): get()
    event['clock']='simulation-clock'; save()
    (tmp_path/'events.jsonl').write_text('{}')
    with pytest.raises(ValueError): get()
    with pytest.raises(ValueError): load_manifest(path,run_id='different',trial_id='12152',target_actor='1',trajectory_path=trajectory)
