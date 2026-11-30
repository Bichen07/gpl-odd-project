from llm_pipeline.allocation_index import build_allocation_index
from llm_pipeline.liability_rule_sources import PDF_SHA256


def _shares(row):
    return {(share["actor"], share["percentage"]) for share in row["shares"]}


def test_pinned_pdf_index_has_one_row_per_printed_outcome():
    index = build_allocation_index()
    rows = index["rows"]
    assert index["pdf_sha256"] == PDF_SHA256
    assert index["page_count"] == 27
    assert len(rows) == 107
    assert len({(row["section"], row["item"]) for row in rows}) == 58
    assert all(sum(share["percentage"] for share in row["shares"]) == 100 for row in rows)

    same = [row for row in rows if row["section"] == "路段同向事故"]
    rear = [row for row in same if row["item"] == "(一)"]
    assert [row["text"][:3] for row in rear] == ["1.A", "2.A"]
    assert all(_shares(row) == {("A", 100), ("B", 0)} for row in rear)
    lane_change = next(row for row in same if row["item"] == "(三)")
    assert lane_change["page"] == 6
    assert "變換車道未注意安全距離追撞B車" in lane_change["text"]
    assert _shares(lane_change) == {("A", 100), ("B", 0)}
    interval = [row for row in same if row["item"] == "(十三)"]
    assert [row["page"] for row in interval] == [9, 9]
    assert _shares(interval[0]) == {("A", 100), ("B", 0)}
    assert _shares(interval[1]) == {("A", 50), ("B", 50)}
    assert "皆未保持行車安全間隔" in interval[1]["text"]
    assert len([row for row in same if row["item"] == "(十五)"]) == 3

    opposite = [row for row in rows if row["section"] == "路段對向事故" and row["item"] == "(七)"]
    assert _shares(opposite[0]) == {("A", 100), ("B", 0)}
    assert _shares(opposite[1]) == {("B", 100), ("A", 0)}
    three = [row for row in rows if row["section"] == "路段對向事故" and row["item"] == "(五)"]
    assert _shares(three[0]) == {("A", 100), ("B", 0), ("C", 0)}
    assert _shares(three[1]) == {("A", 70), ("B", 15), ("C", 15)}

    unsigned = [row for row in rows if row["section"] == "路口事故：類型三" and row["item"] == "(一)"]
    assert unsigned[0]["page"] == 19
    assert "少車道數" in unsigned[0]["text"]
    assert len([row for row in rows if row["section"] == "圓環"]) == 4
    freeway = [row for row in rows if row["section"] == "高速公路" and row["item"] == "(二)"]
    assert len(freeway) == 1 and freeway[0]["page"] == 25
    assert "追撞前面車" in next(row["text"] for row in rows if row["section"] == "高速公路" and row["item"] == "(三)")
