#!/usr/bin/env python3
"""Build a new, local-only conditional case artifact from pinned inputs."""
import argparse
import sys
from pathlib import Path
import yaml
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'app/analyzer/src'))
from capability_sources import sha256_file
from conditional_analysis import analyze, write_new
from phase_a_inputs import load_manifest

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--trial-id',required=True)
p.add_argument('--trajectory',type=Path,required=True)
p.add_argument('--trajectory-sha256',required=True)
p.add_argument('--action',type=Path,required=True)
p.add_argument('--action-sha256',required=True)
p.add_argument('--profile',type=Path,required=True)
p.add_argument('--output',type=Path,required=True)
p.add_argument('--evidence-manifest',type=Path,help='Optional versioned local evidence manifest')
p.add_argument('--run-id',help='Run identity required with evidence manifest')
a=p.parse_args()
if bool(a.evidence_manifest) != bool(a.run_id): p.error('--evidence-manifest and --run-id must be supplied together')
results=(ROOT/'results').resolve()
for path in (a.trajectory,a.action,a.output):
    if not path.resolve().is_relative_to(results): p.error('All case paths must be inside results/')
if sha256_file(a.trajectory)!=a.trajectory_sha256 or sha256_file(a.action)!=a.action_sha256: p.error('Input hash mismatch')
action=yaml.safe_load(a.action.read_text())
ego=[x for x in action.get('agents',[]) if str(x.get('role','')).lower()=='ego']
collisions=[x for x in action.get('interactions',[]) if x.get('type')=='COLLISION']
if len(ego)!=1 or len(collisions)!=1: p.error('Exactly one ego and collision interaction required')
if a.trajectory.parent.name!='raw' or a.trajectory.parent.parent.name not in {f'trial_{a.trial_id}',f'trial{a.trial_id}',f'trial{a.trial_id}_medoid'}: p.error('Trajectory path must identify trial')
if a.action.resolve().parent.parent != a.trajectory.resolve().parent.parent: p.error('Action and trajectory must belong to the same trial directory')
c=collisions[0]
profile=yaml.safe_load(a.profile.read_text())
result=analyze(trial_id=a.trial_id,trajectory_path=a.trajectory,ego_actor=str(ego[0]['track_id']),target_actor=str(c['with_track_id']),collision_time=c.get('key_time'),profile=profile)
if a.evidence_manifest:
    if not a.evidence_manifest.resolve().is_relative_to(results): p.error('Evidence manifest must be inside results/')
    result['external_evidence'] = load_manifest(a.evidence_manifest, run_id=a.run_id, trial_id=a.trial_id,
        target_actor=str(c['with_track_id']), trajectory_path=a.trajectory)
result['action_sha256']=a.action_sha256
result['source_paths']={'trajectory':str(a.trajectory.resolve().relative_to(ROOT)), 'action':str(a.action.resolve().relative_to(ROOT))}
write_new(result,a.output)
print(f'Created {a.output}: {result["status"]}, profile {result["profile_sha256"]}')
