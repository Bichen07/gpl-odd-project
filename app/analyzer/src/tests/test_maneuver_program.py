import lane_centers
from maneuver_program import normalize_phases, phase_profile


def test_right_lane_center_matches_the_width_polynomial():
    # Road 0, lane -1 has a constant width of about 2.55 m, so its center is half of that left of the reference.
    assert abs(lane_centers.center_offset(0, -1, 0) + 1.2768579381334502) < 1e-9
    assert lane_centers.center_offset(0, 1, 0) > 0
    shift, lane = lane_centers.lateral_shift(0, -1, 0, lane_centers.heading_at(0, 0), "left")
    assert lane == 1
    assert shift > 2


def test_brake_then_lane_change_stops_before_the_offset_grows():
    times = [index / 10 for index in range(151)]
    phases = normalize_phases([
        {"action": "brake", "time": 0, "rate": 2},
        {"action": "lane_change", "side": "left", "distance": 4},
    ], 0)
    rows, crept = phase_profile(times, 0, 4, 0, phases, lambda _station, _side: 3)
    stopped = next(row for row in rows if row[2] <= 0.05)
    assert stopped[3] == 0
    assert crept
    assert rows[-1][3] == 3


def test_high_speed_is_clamped_and_cruise_keeps_speed():
    phases = normalize_phases([
        {"action": "accelerate", "time": 0, "rate": 9, "targetSpeed": 20},
        {"action": "cruise"},
    ], 0)
    assert phases[0]["rate"] == 2
    assert phases[0]["target"] == 15
    times = [index / 10 for index in range(11)]
    rows, _crept = phase_profile(times, 0, 10, 0, [{"action": "cruise", "time": 0}], lambda _station, _side: 3)
    assert rows[-1][2] == 10
    already_fast = normalize_phases([{"action": "accelerate", "time": 0, "rate": 1, "targetSpeed": 4}], 0)
    kept = phase_profile(times, 0, 12, 0, already_fast, lambda _station, _side: 3)[0]
    assert kept[-1][2] == 12


def test_phase_times_must_move_forward():
    try:
        normalize_phases([{"action": "brake", "time": 4}, {"action": "hold", "time": 2}], 0)
    except Exception as error:
        assert "forward" in str(error)
    else:
        raise AssertionError("later phase time was accepted")
