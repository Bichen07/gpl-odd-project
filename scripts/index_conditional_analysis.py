#!/usr/bin/env python3
"""Create a local immutable index for existing conditional analysis artifacts."""
import argparse
import json
import re
import sys
from pathlib import Path
import yaml
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'app/analyzer/src'))
from capability_sources import sha256_file
from conditional_analysis import profile_hash, SCHEMA

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--trial-dir',type=Path,required=True)
p.add_argument('--artifact',action='append',required=True,help='Artifact filename within trial processed directory')
a=p.parse_args()
d=a.trial_dir.resolve(); root=(ROOT/'results').resolve()
if not d.is_relative_to(root) or not re.fullmatch(r'trial_\d+',d.name): p.error('Invalid trial directory')
tid=d.name[6:]; processed=d/'processed'; rows=[]; seen=set()
trajectory_hash=sha256_file(d/'raw/trajectory.csv'); action_hash=sha256_file(processed/'action.yaml')
for name in a.artifact:
    if not re.fullmatch(r'conditional_analysis\.[a-zA-Z0-9_.-]+\.yaml',name) or name in seen: p.error('Invalid or duplicate artifact filename')
    seen.add(name); f=processed/name
    if f.is_symlink() or f.resolve().parent!=processed.resolve(): p.error('Artifact must be a direct file')
    obj=yaml.safe_load(f.read_text())
    if (obj.get('schema_version')!=SCHEMA or str(obj.get('trial_id'))!=tid or
        obj.get('trajectory_sha256')!=trajectory_hash or obj.get('action_sha256')!=action_hash or
        obj.get('algorithm_sha256')!=sha256_file(ROOT/'app/analyzer/src/conditional_analysis.py') or
        obj.get('profile_sha256')!=profile_hash(obj.get('profile'))): p.error('Artifact identity or fingerprint mismatch')
    rows.append({'file':name,'sha256':sha256_file(f),'profile_id':obj['profile']['profile_id'],'profile_sha256':obj['profile_sha256']})
if len({x['profile_id'] for x in rows})!=len(rows): p.error('Duplicate profile identity')
index={'schema_version':'conditional-analysis-index/v1','trial_id':tid,'trajectory_sha256':trajectory_hash,'action_sha256':action_hash,'artifacts':sorted(rows,key=lambda x:x['profile_id'])}
with (processed/'conditional_analysis.index.json').open('x',encoding='utf-8') as f:
    json.dump(index,f,indent=2,sort_keys=True);f.write('\n')
print('Created local conditional index for',tid,'with',len(rows),'profiles')
