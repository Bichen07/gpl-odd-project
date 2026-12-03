"""Reference-line side, overlap, and the context sentence."""
from __future__ import annotations

import numpy as np
import pandas as pd

from reference_line import (
    format_reference_line,
    measure_crossing,
    reference_line_sentence,
    reference_station,
)


def _axis_polylines():
    poly = np.array([[0.0, 0.0], [100.0, 0.0]])
    return {21: [poly]}


def test_center_on_the_right_reports_the_crossing_share():
    crossing = measure_crossing(
        50.0,
        -0.36,
        0.0,
        4.5,
        2.0,
        polylines=_axis_polylines(),
        road_id=21,
        size_is_default=True,
    )
    assert crossing is not None
    assert crossing.side == "right"
    assert abs(crossing.signed_m + 0.36) < 0.02
    assert 30 <= round(crossing.opposite_fraction * 100) <= 34
    assert crossing.heading_matches
    text = format_reference_line([("Ego", crossing)])
    assert text is not None
    assert "road 21" in text
    assert "not a painted double-yellow line" in text
    assert "default" in text
    assert "on the right" in text
    assert "heading matches that side" in text


def test_body_clear_of_the_line_is_omitted():
    crossing = measure_crossing(
        50.0,
        -2.5,
        0.0,
        4.5,
        2.0,
        polylines=_axis_polylines(),
        road_id=21,
        size_is_default=True,
    )
    assert crossing is not None
    assert format_reference_line([("Ego", crossing)]) is None


def test_sentence_uses_the_default_rectangle_and_skips_a_clear_body():
    df = pd.DataFrame(
        [
            {"trackId": 0, "time": 1.0, "x": 50.0, "y": -0.36, "heading": 0.0, "road_id": 21},
            {"trackId": 1, "time": 1.0, "x": 50.0, "y": 2.5, "heading": 3.1416, "road_id": 21},
        ]
    )
    text = reference_line_sentence(
        df,
        1.0,
        [(0, "Ego", True), (1, "Oncoming", True)],
        map_tracks_csv=None,
    )
    assert text is None

    import reference_line

    reference_line._POLY_CACHE["mem"] = _axis_polylines()
    text = reference_line_sentence(
        df,
        1.0,
        [(0, "Ego", True), (1, "Oncoming", True)],
        map_tracks_csv="mem",
    )
    assert text is not None
    assert text.startswith("Reference line of road 21")
    assert "Ego center 0.36 m on the right" in text
    assert "Oncoming" not in text
    assert "2.0×4.5 m default" in text


def test_marker_stays_between_the_two_vehicles_closest_to_the_line():
    hit = reference_station(
        [(50.0, -0.4, 21), (54.0, 0.3, 21), (80.0, -8.0, 21)],
        _axis_polylines(),
    )
    assert hit is not None
    assert 51.0 < hit.foot_x < 53.0
