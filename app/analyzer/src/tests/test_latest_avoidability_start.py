from generate_avoidability import latest_start_results


def test_latest_acceleration_start_and_conflict_ahead():
    times = [i / 10 for i in range(101)]

    def frame(time, x, speed):
        return time, x, 0, 0, speed, 2, 1

    ego = [frame(t, t + max(0, t - 3) ** 2, 1 + 2 * max(0, t - 3)) for t in times]
    rear = [frame(t, 2 * t - 5, 2) for t in times]
    road = [[(-10, -3), (80, -3), (80, 3), (-10, 3)]]

    def compare(traffic):
        reports, traces = latest_start_results(ego, traffic, times, road, 3.0, "Rear", 0, True)
        return reports[-1], {trace["id"]: trace for trace in traces}

    report, traces = compare({"Rear": rear})
    assert report["status"] == "passed"
    assert report["startTime"] == traces["advance"]["intervention"] == 2.3
    assert report["nextLaterTest"] == {"time": 2.4, "status": "failed"}

    blocked, traces = compare({"Rear": rear, "Parked": [frame(t, 15, 0) for t in times]})
    assert blocked["status"] == "no_pass"
    assert "advance" not in traces
