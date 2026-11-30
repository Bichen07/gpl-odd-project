"""Validate optional Phase A evidence without promoting simulation truth to detection."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import yaml

STATUSES = {'recorded', 'derived', 'configured', 'assumed', 'unavailable'}


def _file(base, entry):
    if not isinstance(entry, dict) or not entry.get('path') or not entry.get('sha256'):
        raise ValueError('Evidence file requires path and SHA-256')
    path = (base / entry['path']).resolve()
    if not path.is_relative_to(base.resolve()) or not path.is_file():
        raise ValueError('Evidence path is outside the evidence directory or missing')
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != entry['sha256']:
        raise ValueError('Evidence file SHA-256 mismatch')
    return path


def normalize_profile(profile):
    """Normalize the two existing profile schemas without changing their provenance."""
    version = profile.get('schema_version')
    if version == 'conditional-profile/v1':
        from conditional_analysis import validate_profile, profile_hash
        validate_profile(profile)
        return {'schema_version': version, 'profile_id': profile['profile_id'],
                'profile_sha256': profile_hash(profile), 'visibility': profile['visibility'],
                'response_delay_s': profile['response_delay_s']}
    if version == 'perception-profile/v1':
        from perception_profiles import validate_profile, profile_sha256
        validate_profile(profile)
        delays = [profile['latency'][key] for key in ('detection_delay_s', 'planning_delay_s', 'control_delay_s')]
        if any(not math.isfinite(float(x['value'])) for x in delays):
            raise ValueError('Non-finite delay')
        return {'schema_version': version, 'profile_id': profile['profile_id'],
                'profile_sha256': profile_sha256(profile), 'visibility': profile['visibility'],
                'latency': profile['latency']}
    raise ValueError('Unsupported profile schema')


def load_manifest(path, *, run_id, trial_id, target_actor, trajectory_path):
    """Load a bound event interchange; incomplete associations remain unavailable."""
    path = Path(path).resolve()
    manifest = yaml.safe_load(path.read_text())
    if not isinstance(manifest, dict) or manifest.get('schema_version') != 'phase-a-evidence-manifest/v1':
        raise ValueError('Unsupported evidence manifest')
    if str(manifest.get('trial_id')) != str(trial_id) or manifest.get('run_id') != run_id:
        raise ValueError('Evidence run or trial mismatch')
    if manifest.get('timebase') != {'id': 'simulation-clock', 'unit': 's'}:
        raise ValueError('Unknown or mismatched clock')
    if manifest.get('coordinate_frame') != {'id': 'map', 'length_unit': 'm', 'heading_unit': 'rad'}:
        raise ValueError('Unknown or mismatched coordinate frame')
    expected = manifest.get('trajectory_sha256')
    if not expected or hashlib.sha256(Path(trajectory_path).read_bytes()).hexdigest() != expected:
        raise ValueError('Trajectory SHA-256 mismatch')
    result = {'manifest_sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
              'first_detection': {'status': 'unavailable', 'reason': 'No verified detection for target actor.'}}
    entry = manifest.get('perception_events')
    if not entry:
        return result
    event_path = _file(path.parent, entry)
    associations = set()
    association_entry = manifest.get('actor_associations')
    if association_entry:
        association_path = _file(path.parent, association_entry)
        mappings = json.loads(association_path.read_text())
        if not isinstance(mappings, dict) or mappings.get('schema_version') != 'actor-associations/v1' or mappings.get('run_id') != run_id or not isinstance(mappings.get('associations'), list):
            raise ValueError('Invalid actor association artifact')
        for item in mappings['associations']:
            if not all(item.get(k) for k in ('track_id', 'actor_id', 'source', 'method')):
                raise ValueError('Incomplete actor association')
            associations.add((str(item['track_id']), str(item['actor_id'])))
    candidates = []
    for line in event_path.read_text().splitlines():
        if not line.strip():
            continue
        event = json.loads(line)
        if event.get('schema_version') != 'perception-event/v1' or event.get('run_id') != run_id:
            raise ValueError('Invalid event schema or run')
        if event.get('clock') != 'simulation-clock' or event.get('frame') != 'map':
            raise ValueError('Event clock or frame mismatch')
        if event.get('source_kind') != 'perception_pipeline' or event.get('status') != 'recorded':
            raise ValueError('Event is not recorded perception evidence')
        if not all(event.get(k) for k in ('sensor_id', 'track_id', 'producer', 'source')):
            raise ValueError('Event provenance incomplete')
        capture, detection = event.get('capture_time_s'), event.get('detection_time_s')
        if any(isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) for x in (capture, detection)) or detection < capture:
            raise ValueError('Invalid event timestamps')
        if event.get('event_type') == 'detection' and event.get('association') == 'verified' and str(event.get('actor_id')) == str(target_actor):
            if (str(event['track_id']), str(target_actor)) not in associations:
                continue
            candidates.append(event)
    if candidates:
        first = min(candidates, key=lambda x: x['detection_time_s'])
        result['first_detection'] = {'status': 'recorded', 'time_s': first['detection_time_s'],
            'capture_time_s': first['capture_time_s'], 'sensor_id': first['sensor_id'],
            'track_id': first['track_id'], 'source_sha256': entry['sha256'],
            'source': first['source'], 'association_sha256': association_entry['sha256']}
    return result
