from pathlib import Path
from unittest.mock import patch

from llm_pipeline import odd_briefing, odd_chat


def test_guided_retrieval_preserves_context_and_source():
    state = {
        "version": "analysis_state/v1",
        "batchId": "8",
        "run": "fixture",
        "selection": {"trialIds": ["42"], "total": 1},
    }
    question = "What happened in this trial?"
    run = Path("fixture")
    with patch.object(odd_chat, "load_briefing", return_value={"clusters": []}), patch.object(
        odd_chat, "load_cluster_summaries", return_value=[]
    ), patch.object(odd_chat, "has_llm_credentials", return_value=True), patch.object(
        odd_chat, "create_interpretation_llm"
    ), patch.object(
        odd_chat, "_invoke", side_effect=['{"need":"trial","trial_id":"42"}', "Evidence summary."]
    ) as invoke, patch.object(
        odd_chat, "fetch_request", return_value=({"trial_id": "42"}, "trial 42", True)
    ) as fetch, patch.object(odd_chat, "_append_log") as log:
        result = odd_chat.answer(run, question, analysis_state=state)

    assert result["answer"] == "Evidence summary."
    assert result["citations"] == ["trial 42"]
    assert invoke.call_count == 2
    for call in invoke.call_args_list:
        assert any('"version":"analysis_state/v1"' in msg["content"] for msg in call.args[1])
    assert fetch.call_args.args[1]["trial_id"] == "42"
    assert log.call_args.args[1] == question


def test_briefing_identifies_named_ego_directory(tmp_path):
    run = tmp_path / "batch7_ITRILatest" / "3_cluster_s=0.7395"
    run.mkdir(parents=True)
    briefing = odd_briefing.build_briefing(run)
    assert briefing["run"]["batch_id"] == 7
    assert briefing["run"]["ego_name"] == "ITRILatest"
