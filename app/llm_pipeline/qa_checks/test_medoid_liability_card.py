from pathlib import Path

import yaml

from llm_pipeline.cluster_cards import medoid_card_block


def test_medoid_card_limits_liability_context_to_configuration_and_gaps(tmp_path: Path):
    cluster = tmp_path / "cluster0"
    output = cluster / "trial42_medoid" / "output"
    output.mkdir(parents=True)
    path = output / "trial42_medoid_analysis.yaml"
    doc = {
        "trial_id": "42",
        "outcome": "collision",
        "liability_analysis": {
            "status": "insufficient_evidence",
            "collision_manner": "sideswipe_same_direction",
            "missing": ["Contact surfaces are unverified."],
            "reason": "Excluded narrative.",
            "shares": [{"actor": "Ego", "percentage": 100}],
        },
    }
    path.write_text(yaml.safe_dump(doc), encoding="utf-8")
    card = medoid_card_block(cluster)
    assert card
    assert "medoid-only contact configuration: sideswipe_same_direction" in card
    assert "medoid-only evidence gaps: Contact surfaces are unverified." in card
    assert "100" not in card
    assert "Excluded narrative" not in card
    doc.pop("liability_analysis")
    path.write_text(yaml.safe_dump(doc), encoding="utf-8")
    assert "medoid-only" not in medoid_card_block(cluster)
