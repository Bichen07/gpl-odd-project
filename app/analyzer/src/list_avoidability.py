"""List saved trials that have an avoidance result for a batch and Ego."""

import json
import sys

from avoidability_cache import iter_cached_replays, replay_priority
from generate_avoidability import CACHE


def list_trials(scope, cache=CACHE):
    trials = {}
    for run, trial, replay in iter_cached_replays(scope, cache):
        priority = replay_priority(run, replay)
        if trial not in trials or priority > trials[trial]:
            trials[trial] = priority
    return sorted((trial for trial, (_, _, has_output) in trials.items() if has_output), key=int)


if __name__ == "__main__":
    print(json.dumps(list_trials(json.load(sys.stdin))))
