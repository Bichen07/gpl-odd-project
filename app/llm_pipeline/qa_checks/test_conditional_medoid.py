import hashlib
import json
from pathlib import Path
from llm_pipeline.conditional_medoid import load_conditional_medoid


def test_conditional_medoid_rejects_changed_artifact_or_trajectory(tmp_path: Path):
    root=tmp_path/'cluster1'; p=root/'trial_12152'; (root/'raw').mkdir(parents=True); (p/'raw').mkdir(parents=True); (p/'processed').mkdir()
    trajectory=b'trajectory'; action=b'action'; digest=lambda value: hashlib.sha256(value).hexdigest()
    (root/'raw/trajectory.csv').write_bytes(trajectory); (p/'raw/trajectory.csv').write_bytes(trajectory); (p/'processed/action.yaml').write_bytes(action)
    doc={'schema_version':'conditional-analysis/v1','trial_id':'12152','status':'assumed','primary_verdict_unchanged':True,'trajectory_sha256':digest(trajectory),'action_sha256':digest(action),'profile_sha256':'profile','profile':{'profile_id':'demo'},'scenarios':[]}
    raw=json.dumps(doc).encode(); name='conditional_analysis.demo.yaml'; (p/'processed'/name).write_bytes(raw)
    index={'schema_version':'conditional-analysis-index/v1','trial_id':'12152','trajectory_sha256':digest(trajectory),'action_sha256':digest(action),'artifacts':[{'file':name,'sha256':digest(raw),'profile_id':'demo','profile_sha256':'profile'}]}
    (p/'processed/conditional_analysis.index.json').write_text(json.dumps(index))
    assert load_conditional_medoid(root,'12152')[0]['profile_id']=='demo'
    assert load_conditional_medoid(root,'12153') is None
    (p/'processed'/name).write_bytes(raw+b' ')
    assert load_conditional_medoid(root,'12152') is None
    (p/'processed'/name).write_bytes(raw); (root/'raw/trajectory.csv').write_bytes(b'other')
    assert load_conditional_medoid(root,'12152') is None
