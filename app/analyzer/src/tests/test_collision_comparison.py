import pytest

from collision_comparison import compare


def samples(*, lateral=0, target_change=None, gap=False):
    rows = ["trackId,time,x,y,heading,velocity"]
    for i in range(25):
        if gap and 5 <= i <= 9:
            continue
        t = i / 10
        x = 12 if target_change is None or t < 1 else target_change
        rows += [f"0,{t},{t * 5},0,0,5", f"1,{t},{x},{lateral},0,0"]
    return "\n".join(rows)


def run(trajectory, **changes):
    baseline = dict(perception="perfect", range_m=40, fov_deg=120, delay_s=0, brake_mps2=5)
    return compare(trajectory, 2.4, ["0", "1"], [baseline, {**baseline, **changes}])


def test_delay_and_braking_sensitivity():
    result = run(samples(), delay_s=1.5)
    a, b = result["configurations"]
    assert result["changed_inputs"] == ["delay_s"]
    assert a["conflict_trigger_s"] == b["conflict_trigger_s"] == 0
    assert a["sampled_overlap"] is False
    assert b["first_sampled_overlap_s"] == 1.5
    assert run(samples(), brake_mps2=0)["configurations"][1]["first_sampled_overlap_s"] == 1.5


def test_perception_and_future_motion():
    a, b = run(samples(), perception="reference", range_m=8)["configurations"]
    assert a["conflict_trigger_s"] == 0
    assert b["first_available_s"] == b["conflict_trigger_s"] == 0.8
    assert not b["left_censored"]
    assert run(samples(target_change=30))["configurations"][0]["conflict_trigger_s"] == 0
    b = run(samples(), perception="reference")["configurations"][1]
    assert b["left_censored"]


@pytest.mark.parametrize(("trajectory", "changes", "reason"), [
    (samples(lateral=10), {}, "did not trigger"),
    (samples(gap=True), {}, "Insufficient"),
    (samples(), {"delay_s": 2.4}, "before original contact"),
])
def test_unavailable_outcome(trajectory, changes, reason):
    side = run(trajectory, **changes)["configurations"][1]
    assert side["sampled_overlap"] is None
    assert reason in side["reason"]


def test_identical_settings_and_reproducibility():
    a = run(samples())
    assert not a["changed_inputs"]
    assert a["configurations"][0] == a["configurations"][1]
    assert a == run(samples())


def test_replay_analysis_uses_matched_poses_without_medoid_metadata():
    from collision_comparison import compare_replay

    times = [i / 10 for i in range(25)]
    ego = [[t, t * 5, 0, 0] for t in times]
    target = [[t, 12, 0, 0] for t in times]
    settings = dict(perception="perfect", range_m=40, fov_deg=120, delay_s=0, brake_mps2=5)
    replay = dict(ego="Ego", target="Other", samples=[ego, target])
    result = compare_replay(replay, [settings, {**settings, "brake_mps2": 0}])
    assert result["collision_time_s"] == 1.5
    assert result["replay_overlap_coverage"] == "sampled"
    assert result["configurations"][0]["conflict_trigger_s"] == 0.1
    assert result["configurations"][0]["sampled_overlap"] is False
    assert result["configurations"][1]["sampled_overlap"] is True

    replay["samples"] = [ego, [[t, 12, 10, 0] for t in times]]
    result = compare_replay(replay, [settings, settings])
    assert result["collision_time_s"] is None
    assert result["evaluation_end_s"] == 2.4
    assert result["configurations"][0]["sampled_overlap"] is None

    replay["samples"] = [ego, [[t, 12, 10, 0] for t in times[5:16:5]]]
    result = compare_replay(replay, [settings, settings])
    assert result["replay_overlap_coverage"] == "incomplete"
    assert result["configurations"][0]["sampled_overlap"] is None
