import copy
from pathlib import Path
import pytest
import yaml
from conditional_analysis import analyze, profile_hash, _overlap

PROFILE=Path(__file__).resolve().parents[2]/'config/conditional_profiles/demonstration.yaml'
@pytest.fixture
def profile(): return yaml.safe_load(PROFILE.read_text())

def test_profiles_reject_nonfinite_and_preserve_hash(profile):
    assert len(profile_hash(profile))==64
    changed=copy.deepcopy(profile); changed['response_delay_s']['value']=float('nan')
    with pytest.raises(ValueError): profile_hash(changed)
    changed=copy.deepcopy(profile); changed['response_delay_s']['value']=1.0
    assert profile_hash(changed)!=profile_hash(profile)
    changed=copy.deepcopy(profile); changed['response_delay_s']['status']='recorded'
    with pytest.raises(ValueError): profile_hash(changed)

def test_oriented_box_overlap():
    a={'x':0,'y':0,'heading':0,'length':4,'width':2}
    b={'x':0,'y':1.9,'heading':0,'length':4,'width':2}
    assert _overlap(a,b)
    b['y']=2.1
    assert not _overlap(a,b)

def test_sensitivity_and_missing_target(tmp_path,profile):
    path=tmp_path/'trajectory.csv'
    rows=['trackId,time,x,y,heading,velocity']
    for i in range(21):
        t=i/10; rows.extend([f'0,{t},{t*5},0,0,5',f'1,{t},8,0,0,0'])
    path.write_text('\n'.join(rows)+'\n')
    p=copy.deepcopy(profile); p['response_delay_s']['value']=0
    result=analyze(trial_id='synthetic',trajectory_path=path,ego_actor='0',target_actor='1',collision_time=2.0,profile=p)
    scenarios={r['id']:r for r in result['scenarios']}
    assert scenarios['maintain_speed']['sampled_overlap'] is True
    assert scenarios['brake_8_2']['sampled_overlap'] is False
    assert result['first_detection']['status']=='unavailable'
    assert result['fov_range_opportunity']['left_censored'] is True
    assert result['primary_verdict_unchanged'] is True
    missing=analyze(trial_id='synthetic',trajectory_path=path,ego_actor='0',target_actor='missing',collision_time=2.0,profile=p)
    assert missing['status']=='unavailable'

def test_response_after_horizon(tmp_path,profile):
    p=copy.deepcopy(profile); p['response_delay_s']['value']=2
    path=tmp_path/'trajectory.csv';path.write_text('trackId,time,x,y,heading,velocity\n0,0,0,0,0,1\n1,0,2,0,0,0\n')
    result=analyze(trial_id='x',trajectory_path=path,ego_actor='0',target_actor='1',collision_time=0,profile=p)
    assert result['status']=='unavailable'

def test_missing_frames_are_unavailable(tmp_path,profile):
    path=tmp_path/'trajectory.csv'
    path.write_text('trackId,time,x,y,heading,velocity\n0,0,0,0,0,1\n1,0,2,0,0,0\n0,1,1,0,0,1\n1,1,2,0,0,0\n')
    result=analyze(trial_id='x',trajectory_path=path,ego_actor='0',target_actor='1',collision_time=1,profile=profile)
    assert result['status']=='unavailable'
    assert result['scenarios']==[]

def test_unsynchronised_actor_frames_are_not_fabricated(tmp_path,profile):
    path=tmp_path/'trajectory.csv'
    path.write_text('trackId,time,x,y,heading,velocity\n0,0,0,0,0,1\n1,0.05,2,0,0,0\n0,0.1,0.1,0,0,1\n1,0.15,2,0,0,0\n')
    result=analyze(trial_id='x',trajectory_path=path,ego_actor='0',target_actor='1',collision_time=0.1,profile=profile)
    assert result['status']=='unavailable'
    assert result['first_detection']['status']=='unavailable'
