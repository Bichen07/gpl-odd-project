from archived_trial_motion import recording_source


def row(trial, batch, filename):
    return {"id": trial, "batchId": batch, "esminiDat": {"filename": filename}}


def test_payload_suffix_uses_the_sidecar_index():
    sidecar = {"9": {"11992": 2902}}
    assert recording_source(row(11992, 9, "esmini_9_906-1.dat"), "11992", sidecar) == "esmini_9_2902.csv"


def test_payload_suffix_without_a_sidecar_entry_is_not_guessed():
    assert recording_source(row(11992, 9, "esmini_9_906-1.dat"), "11992", {}) is None


def test_unsuffixed_name_is_used_when_the_sidecar_has_no_entry():
    assert recording_source(row(7342, 9, "esmini_9_1328.dat"), "7342", {}) == "esmini_9_1328.csv"


def test_sidecar_entry_for_another_batch_is_ignored():
    sidecar = {"7": {"7342": 1075}}
    assert recording_source(row(7342, 9, "esmini_9_1328.dat"), "7342", sidecar) == "esmini_9_1328.csv"


def test_sidecar_wins_over_the_embedded_index():
    sidecar = {"9": {"7342": 1328}}
    assert recording_source(row(7342, 9, "esmini_9_9999.dat"), "7342", sidecar) == "esmini_9_1328.csv"
