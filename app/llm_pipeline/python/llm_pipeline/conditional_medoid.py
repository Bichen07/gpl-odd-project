"""Read source-bound conditional evidence for optional medoid context."""
from __future__ import annotations
import hashlib
import json
import re
from pathlib import Path
import yaml


def _read(root: Path, path: Path, limit: int = 2 * 1024 * 1024) -> bytes:
    if path.resolve() != path or not path.is_relative_to(root) or not path.is_file() or path.stat().st_size > limit:
        raise ValueError('Invalid conditional evidence path')
    return path.read_bytes()


def _hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_conditional_medoid(cluster_dir: Path, trial_id: str):
    """Return structured, assumed context, or None for missing/invalid legacy packs."""
    if not re.fullmatch(r'\d+', str(trial_id)):
        return None
    root=cluster_dir.resolve()
    archive=root / f'trial_{trial_id}'
    try:
        trajectory=_read(root,archive/'raw/trajectory.csv',32*1024*1024)
        if _hash(trajectory)!=_hash(_read(root,root/'raw/trajectory.csv',32*1024*1024)): return None
        action=_read(root,archive/'processed/action.yaml')
        index=json.loads(_read(root,archive/'processed/conditional_analysis.index.json'))
        if (index.get('schema_version')!='conditional-analysis-index/v1' or str(index.get('trial_id'))!=str(trial_id)
            or index.get('trajectory_sha256')!=_hash(trajectory) or index.get('action_sha256')!=_hash(action)
            or not isinstance(index.get('artifacts'),list) or not 1<=len(index['artifacts'])<=8): return None
        output=[]
        for entry in index['artifacts']:
            name=entry.get('file','')
            if not re.fullmatch(r'conditional_analysis\.[a-zA-Z0-9_.-]+\.yaml',name): return None
            data=_read(root,archive/'processed'/name)
            if _hash(data)!=entry.get('sha256'): return None
            doc=yaml.safe_load(data)
            if (doc.get('schema_version')!='conditional-analysis/v1' or str(doc.get('trial_id'))!=str(trial_id)
                or doc.get('status') not in ('assumed','unavailable') or doc.get('primary_verdict_unchanged') is not True
                or doc.get('trajectory_sha256')!=_hash(trajectory) or doc.get('action_sha256')!=_hash(action)
                or doc.get('profile_sha256')!=entry.get('profile_sha256')
                or doc.get('profile',{}).get('profile_id')!=entry.get('profile_id')): return None
            output.append({'profile_id':entry['profile_id'],'profile_sha256':entry['profile_sha256'],
                           'artifact_sha256':entry['sha256'],'status':doc['status'],
                           'assumed_profile':doc['profile'],
                           'fov_range_opportunity':doc.get('fov_range_opportunity'),
                           'assumed_response_s':doc.get('assumed_response_s'),
                           'scenarios':doc.get('scenarios',[]),'limitations':doc.get('limitations',[])})
        return output
    except (OSError, ValueError, KeyError, TypeError, yaml.YAMLError):
        return None
