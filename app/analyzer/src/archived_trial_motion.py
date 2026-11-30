"""Read a single trial from the pinned replay ZIP without loading the whole archive."""
import hashlib
from io import TextIOWrapper
import json
import re
import sys
from zipfile import ZipFile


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


def load_recording(filename, digest, trial):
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
            row = json.loads(archive.read(members[0]))["ITRI"]["trials"].get(trial)
    if not row or str(row.get("id")) != trial:
        return None
    match = re.fullmatch(r"esmini_(\d+)_(\d+)\.dat", (row.get("esminiDat") or {}).get("filename") or "")
    if not match or match[1] != str(row.get("batchId")):
        return None
    collision = next((metric.get("value") for metric in (row.get("testObjectives") or {}).get("criticalityMetrics", [])
                      if (metric.get("keyPerformanceIndicator") or {}).get("name") == "collision"), None)
    return {"source": f"esmini_{match[1]}_{match[2]}.csv",
            "collision": bool(collision) if collision in (0, 1) else None}


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--recording":
        result = load_recording(*args[1:])
    else:
        result = load_record(*args[1:]) if args and args[0] == "--replay" else load_actors(*args)
    print(json.dumps(result, allow_nan=False))
