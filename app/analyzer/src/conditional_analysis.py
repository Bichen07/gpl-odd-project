"""Illustrative, sampled counterfactuals; never a record of ADS perception."""
from __future__ import annotations
import csv
import hashlib
import json
import math
from pathlib import Path
import yaml
from capability_sources import sha256_file

SCHEMA = 'conditional-analysis/v1'
LIMITATIONS = [
    'FOV/range opportunity is not actual detection; occlusion is unknown.',
    'If the first available frame already satisfies FOV/range, earlier entry time is unknown.',
    'Other actor follows its recorded trajectory even when Ego behavior changes.',
    'Straight-line constant deceleration and vehicle dimensions are assumed.',
    'Archived actor reference points are assumed to be the centers of the oriented rectangles.',
    'Overlap is checked only at sampled frames; no continuous collision guarantee.',
    'Results do not establish legal responsibility, certification, or actual system decisions.',
]

def _number(obj, unit, *, positive=False):
    if not isinstance(obj, dict) or obj.get('status') != 'assumed' or obj.get('unit') != unit or not obj.get('source'):
        raise ValueError('Each profile number needs assumed status, unit, and source')
    value = obj.get('value')
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError('Profile values must be finite numbers')
    if value < 0 or (positive and value == 0):
        raise ValueError('Profile value out of range')
    return float(value)

def validate_profile(profile):
    if not isinstance(profile, dict) or profile.get('schema_version') != 'conditional-profile/v1' or profile.get('status') != 'assumed' or not all(profile.get(k) for k in ('profile_id', 'rationale', 'applicability')):
        raise ValueError('Invalid assumed profile identity')
    v = profile['visibility']
    fov = _number(v['horizontal_fov_deg'], 'deg', positive=True)
    near, far = _number(v['near_range_m'], 'm'), _number(v['far_range_m'], 'm', positive=True)
    if fov > 360 or near >= far: raise ValueError('Invalid visibility limits')
    _number(profile['response_delay_s'], 's')
    for name in ('ego', 'target'):
        d = profile['vehicle_dimensions_m'][name]
        if d.get('status') != 'assumed' or not d.get('source'): raise ValueError('Dimensions require assumed provenance')
        for k in ('length', 'width'):
            if isinstance(d.get(k), bool) or not isinstance(d.get(k), (int, float)) or not math.isfinite(d[k]) or d[k] <= 0: raise ValueError('Invalid dimensions')
    ids = set()
    for scenario in profile.get('scenarios', []):
        if not scenario.get('id') or scenario['id'] in ids: raise ValueError('Invalid scenario identity')
        ids.add(scenario['id']); _number(scenario['deceleration'], 'm/s^2')
    if len(ids) < 2: raise ValueError('At least two sensitivity scenarios are required')
    return profile

def profile_hash(profile):
    validate_profile(profile)
    return hashlib.sha256(json.dumps(profile, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()

def _overlap(a, b):
    # Separating-axis theorem for two oriented rectangles.
    def axes(h): return ((math.cos(h), math.sin(h)), (-math.sin(h), math.cos(h)))
    au, av = axes(a['heading']); bu, bv = axes(b['heading'])
    delta = (b['x']-a['x'], b['y']-a['y'])
    dot = lambda u,v: u[0]*v[0] + u[1]*v[1]
    for axis in (au,av,bu,bv):
        ar = a['length']/2*abs(dot(au,axis)) + a['width']/2*abs(dot(av,axis))
        br = b['length']/2*abs(dot(bu,axis)) + b['width']/2*abs(dot(bv,axis))
        if abs(dot(delta,axis)) > ar+br: return False
    return True

def _read(path, actor):
    values = {}
    with Path(path).open(newline='', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            if str(row.get('trackId') or row.get('track_id') or row.get('name')) != str(actor): continue
            try:
                t,x,y,h,v = (float(row[k]) for k in ('time','x','y','heading','velocity'))
                if not all(math.isfinite(n) for n in (t,x,y,h,v)) or v < 0 or t in values: raise ValueError()
                values[t] = {'x':x, 'y':y, 'heading':h, 'velocity':v}
            except (ValueError, KeyError, TypeError): raise ValueError('Invalid or duplicate trajectory sample')
    return values

def analyze(*, trial_id, trajectory_path, ego_actor, target_actor, collision_time, profile):
    validate_profile(profile)
    path=Path(trajectory_path)
    result={'schema_version':SCHEMA, 'trial_id':str(trial_id), 'status':'assumed',
            'profile':profile, 'profile_sha256':profile_hash(profile),
            'method': 'fixed-heading-sampled-oriented-box/v1',
            'algorithm_sha256': sha256_file(Path(__file__)),
            'trajectory_sha256':sha256_file(path), 'actors':{'ego':str(ego_actor),'target':str(target_actor)},
            'collision_time_s':collision_time, 'primary_verdict_unchanged':True, 'limitations':LIMITATIONS,
            'first_detection':{'status':'unavailable'}, 'occlusion':{'status':'unavailable'}, 'scenarios':[]}
    if not isinstance(collision_time,(int,float)) or not math.isfinite(collision_time):
        result.update(status='unavailable', rationale='Collision time unavailable.'); return result
    ego,target=_read(path,ego_actor),_read(path,target_actor)
    times=sorted(t for t in set(ego)&set(target) if t <= collision_time)
    if not times or abs(times[-1]-collision_time)>0.11 or any(b-a>0.25 for a,b in zip(times,times[1:])):
        result.update(status='unavailable', rationale='Insufficient synchronized trajectory coverage.'); return result
    vis=profile['visibility']; fov=vis['horizontal_fov_deg']['value']/2
    candidate=None
    for t in times:
        e,o=ego[t],target[t]; dx=o['x']-e['x']; dy=o['y']-e['y']; distance=math.hypot(dx,dy)
        angle=(math.degrees(math.atan2(dy,dx)-e['heading'])+180)%360-180
        if vis['near_range_m']['value'] <= distance <= vis['far_range_m']['value'] and abs(angle)<=fov:
            candidate={'time_s':t,'range_m':distance,'bearing_deg':angle,'status':'derived_under_assumptions',
                       'left_censored':t == times[0]}; break
    result['fov_range_opportunity']=candidate
    if candidate is None:
        result.update(status='unavailable', rationale='No FOV/range candidate in synchronized samples.'); return result
    response = candidate['time_s'] + profile['response_delay_s']['value']
    result['assumed_response_s']=response
    if response >= collision_time:
        result.update(status='unavailable', rationale='Assumed response is at or after the recorded/derived collision time.'); return result
    starts=[t for t in times if t >= response]
    if not starts:
        result.update(status='unavailable', rationale='Assumed response falls after available samples.'); return result
    start=starts[0]; initial=ego[start]; result['simulation_start_s']=start
    for sc in profile['scenarios']:
        decel=sc['deceleration']['value']; initial_v=initial['velocity']; overlap=None
        for t in times:
            if t < start: continue
            dt=t-start; moving=min(dt,initial_v/decel) if decel>0 else dt
            travel=initial_v*moving-0.5*decel*moving*moving
            a={'x':initial['x']+travel*math.cos(initial['heading']), 'y':initial['y']+travel*math.sin(initial['heading']), 'heading':initial['heading'], **profile['vehicle_dimensions_m']['ego']}
            b={**target[t], **profile['vehicle_dimensions_m']['target']}
            if _overlap(a,b): overlap=t; break
        result['scenarios'].append({'id':sc['id'], 'deceleration_mps2':decel, 'status':'assumed',
                                    'sampled_overlap': overlap is not None, 'first_sampled_overlap_s':overlap})
    return result

def write_new(result,path):
    path=Path(path); path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('x',encoding='utf-8') as f: yaml.safe_dump(result,f,sort_keys=False,allow_unicode=True)
