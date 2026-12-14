"""Read avoidability results by batch, Ego and trial, including legacy run-scoped rows."""

from contextlib import closing
import hashlib
import json
import sqlite3
import sys
import zlib

import generate_avoidability as generator


def iter_cached_replays(scope, cache, *, trial=None, current_version_only=True):
    if not cache.is_file():
        return
    prefix_parts = [scope["batch"], scope["ego"]]
    if scope.get("run"):
        prefix_parts.append(scope["run"])
    prefix = json.dumps(prefix_parts, separators=(",", ":"))[:-1] + ","
    with closing(sqlite3.connect(f"{cache.as_uri()}?mode=ro", uri=True, timeout=15)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'replays'").fetchone():
            return
        query = "SELECT scope, payload FROM replays WHERE scope >= ? AND scope < ?"
        args = (prefix, prefix + "\uffff")
        if trial is not None:
            query += " AND json_extract(scope, '$[3]') = ?"
            args += (trial,)
        for key, payload in db.execute(query + " ORDER BY rowid DESC", args):
            _, _, run, trial_id = json.loads(key)
            replay = json.loads(zlib.decompress(payload))
            if not current_version_only or replay.get("generatorVersion") == generator.VERSION:
                yield run, trial_id, replay


def replay_priority(run, replay):
    # A current trial-scoped result supersedes older run-scoped results.
    # Among legacy copies, preserve a resolved result when one exists.
    return (not run, resolved(replay), bool(replay["alternatives"]))


def resolved(replay):
    return any(alternative.get("resolved") is True for alternative in replay["alternatives"])


def store_replay(request, replay):
    """Keep a described trajectory with the trial's saved avoidance result."""
    scope = json.dumps([
        request.get("batch", ""), request.get("ego", ""), request.get("run") or "", str(request.get("trial", "")),
    ], separators=(",", ":"))
    payload = zlib.compress(json.dumps(replay, separators=(",", ":")).encode())
    with sqlite3.connect(generator.CACHE, timeout=15) as db:
        db.execute("CREATE TABLE IF NOT EXISTS replays (scope TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, payload BLOB NOT NULL)")
        db.execute("INSERT OR REPLACE INTO replays VALUES (?, ?, ?)",
                   (scope, replay.get("evidenceFingerprint") or "", payload))


def saved_traffic_comparison(request):
    """Run an explicitly conditional comparison on the previous saved traffic."""
    recorded = generator.recorded_scene(request)
    try:
        generator.filled_scenario(generator.RECORDS, recorded["sourceRecording"])
    except generator.MissingFilledScenario:
        pass
    else:
        raise generator.Unsupported("Use the regular search when the original traffic script is available.")
    row = max(iter_cached_replays(dict(request, run=None), generator.CACHE, trial=request["trial"],
                                  current_version_only=False),
              key=lambda item: replay_priority(item[0], item[2]), default=None)
    if row is None or recorded["impactTime"] is None:
        raise generator.Unsupported("No matching saved traffic is available for this collision.")
    _, _, saved = row
    same_recording = (saved.get("sourceRecording") == recorded["sourceRecording"]
                      and saved.get("impactTime") == recorded["impactTime"]
                      and saved.get("conflictActor") == recorded["conflictActor"]
                      and saved.get("original") == json.loads(json.dumps(recorded["original"])))
    if not same_recording or not saved.get("road") or not saved.get("traffic"):
        raise generator.Unsupported("The saved traffic could not be matched to the original recording.")
    traffic = saved["traffic"]
    times = [frame[0] for frame in next(iter(traffic.values()))]
    peers = {name: track for name, track in saved["original"].items() if name != "Ego"}
    if traffic.keys() != peers.keys() or any(
        track[:len(peers[name])] != peers[name] or [frame[0] for frame in track] != times
        for name, track in traffic.items()
    ):
        raise generator.Unsupported("The saved traffic clock or poses differ from the original recording.")
    extended = times[-1] > saved["recordedEnd"] and bool(saved.get("donors"))
    complete = extended or all(map(generator.stationary, traffic.values()))
    results, alternatives = generator.latest_start_results(
        recorded["original"]["Ego"], traffic, times, saved["road"], recorded["impactTime"], recorded["conflictActor"],
        saved.get("scriptedTrafficEarliest", 0), complete)
    digest = hashlib.sha256(json.dumps([generator.VERSION, traffic, saved["road"],
                                        saved.get("evidenceFingerprint")], sort_keys=True).encode()).hexdigest()
    replay = dict(saved, alternatives=alternatives, latestStarts=results, conditionalSavedTraffic=True,
                  generated=False, evidenceFingerprint=digest, evaluationEnd=times[-1])
    if request["mode"] == "csv":
        csv = generator.csv_for(replay, request["choice"])
        return {"status": "ok", "csv": csv} if csv is not None else {"status": "not_generated"}
    return {"status": "ok", "replay": replay}


def run(request):
    if request.get("savedTraffic"):
        return saved_traffic_comparison(request)
    if request["mode"] == "generate":
        try:
            return generator.run(dict(request, run=""))
        except generator.MissingTrafficScript as error:
            has_saved = any(iter_cached_replays(dict(request, run=None), generator.CACHE,
                                                trial=request["trial"], current_version_only=False))
            return {"status": "unavailable", "message": str(error), "savedTrafficAvailable": has_saved}

    row = max(iter_cached_replays(dict(request, run=None), generator.CACHE, trial=request["trial"]),
              key=lambda item: replay_priority(item[0], item[2]), default=None)
    if row is None:
        if request["mode"] == "csv":
            return {"status": "not_generated"}
        return {"status": "ok", "replay": generator.recorded_scene(request), "recordedOnly": True}
    _, _, replay = row
    if request["mode"] == "csv":
        csv = generator.csv_for(replay, request["choice"])
        return {"status": "ok", "csv": csv} if csv is not None else {"status": "not_generated"}
    return {"status": "ok", "replay": replay, "cached": True}


if __name__ == "__main__":
    try:
        print(json.dumps(run(json.load(sys.stdin)), separators=(",", ":"), allow_nan=False))
    except generator.Unsupported as error:
        print(json.dumps({"status": "unavailable", "message": str(error)}))
