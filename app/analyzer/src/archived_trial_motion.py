"""Read a single trial from the pinned replay ZIP without loading the whole archive."""
import hashlib
from io import TextIOWrapper
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

# Payload appends "-N" when an uploaded name collides, so esmini_9_906-1.dat is
# not the recording esmini_9_906.csv. The materializer stores the unique index.
_CSV_INDEX = Path(__file__).resolve().parents[3] / "simulation/ros/.cache/scenario_search/records/trial_csv_index_map.json"
_csv_index = None


def read_trial(stream, trial_id):
    decoder = json.JSONDecoder()
    pending = ""
    offset = 0

    def more():
        nonlocal pending, offset
        chunk = stream.read(1024 * 1024)
        if not chunk:
            raise ValueError("Unexpected end of replay archive")
        pending = pending[offset:] + chunk
        offset = 0

    def value():
        nonlocal offset
        while True:
            try:
                result, offset = decoder.raw_decode(pending, offset)
                return result
            except json.JSONDecodeError:
                more()

    def next_token():
        nonlocal offset
        while True:
            while offset < len(pending):
                if pending[offset] not in " \t\r\n":
                    return pending[offset]
                offset += 1
            more()

    if next_token() != "{":
        raise ValueError("Expected trial map")
    offset += 1
    while next_token() != "}":
        key = value()
        if next_token() != ":":
            raise ValueError("Expected trial key")
        offset += 1
        next_token()
        record = value()
        if key == trial_id:
            return record
        if next_token() == "}":
            break
        if pending[offset] != ",":
            raise ValueError("Expected trial separator")
        offset += 1
    return None


def load_record(filename, digest, trial):
    with open(filename, "rb") as raw:
        fingerprint = hashlib.sha256()
        for chunk in iter(lambda: raw.read(1024 * 1024), b""):
            fingerprint.update(chunk)
        if fingerprint.hexdigest() != digest:
            raise ValueError("Replay archive fingerprint mismatch")
        raw.seek(0)
        with ZipFile(raw) as archive, TextIOWrapper(archive.open("rawTrajectories.json")) as stream:
            return read_trial(stream, trial)


def load_actors(filename, digest, trial):
    record = load_record(filename, digest, trial)
    if record is None:
        return {}
    return {
        actor: [[time, pose["x"], pose["y"], pose["yaw"]]
                for time, pose in zip(record["time"], track) if pose is not None]
        for actor, track in record["trajectory"].items()
    }


def load_trial_index(filename, digest):
    with open(filename, "rb") as raw:
        fingerprint = hashlib.sha256()
        for chunk in iter(lambda: raw.read(1024 * 1024), b""):
            fingerprint.update(chunk)
        if fingerprint.hexdigest() != digest:
            raise ValueError("Analysis archive fingerprint mismatch")
        raw.seek(0)
        with ZipFile(raw) as archive:
            members = [name for name in archive.namelist() if name in {"sc1_please-1.json", "trajectories.json"}]
            if len(members) != 1:
                raise ValueError("Expected one case study trial index")
            return json.loads(archive.read(members[0]))["ITRI"]["trials"]


def _csv_sidecar():
    global _csv_index
    if _csv_index is None:
        try:
            loaded = json.loads(_CSV_INDEX.read_text())
        except (OSError, json.JSONDecodeError):
            loaded = {}
        _csv_index = loaded if isinstance(loaded, dict) else {}
    return _csv_index


def recording_source(row, trial, sidecar):
    """Return the esmini CSV name for one catalog row.

    A suffixed Payload name is resolved only through ``sidecar``, which is
    keyed by the row's own esmini batch. The embedded index is not unique, so
    a name such as ``esmini_9_906-1.dat`` is never read as ``esmini_9_906.csv``.
    An unsuffixed name is used only when the sidecar has no entry.
    """
    if not isinstance(row, dict) or str(row.get("id")) != str(trial):
        return None
    batch = row.get("batchId")
    entries = sidecar.get(str(batch)) if isinstance(sidecar, dict) else None
    if isinstance(entries, dict) and str(trial) in entries:
        try:
            index = int(entries[str(trial)])
        except (TypeError, ValueError):
            index = -1
        if index >= 0:
            return f"esmini_{batch}_{index}.csv"
    match = re.fullmatch(r"esmini_(\d+)_(\d+)\.dat", (row.get("esminiDat") or {}).get("filename") or "")
    if match and match[1] == str(batch):
        return f"esmini_{match[1]}_{match[2]}.csv"
    return None


def recording_identity(row, trial):
    source = recording_source(row, trial, _csv_sidecar())
    if source is None:
        return None
    collision = next((metric.get("value") for metric in (row.get("testObjectives") or {}).get("criticalityMetrics", [])
                      if (metric.get("keyPerformanceIndicator") or {}).get("name") == "collision"), None)
    return {"source": source,
            "collision": bool(collision) if collision in (0, 1) else None}


def load_recording(filename, digest, trial):
    return recording_identity(load_trial_index(filename, digest).get(trial), trial)


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--recording":
        result = load_recording(*args[1:])
    else:
        result = load_record(*args[1:]) if args and args[0] == "--replay" else load_actors(*args)
    print(json.dumps(result, allow_nan=False))
