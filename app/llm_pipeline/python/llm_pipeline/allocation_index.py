"""Build the allocation index from the pinned NLIA PDF.

One row is one printed outcome. An item that prints both 100/0 and 50/50
becomes two rows. The sentence and the shares are taken from the page.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from .liability_rule_sources import PDF_SHA256, _pdf_page_count, _pinned_pdf


_ITEM = re.compile(r"^\(([一二三四五六七八九十]+)\)$")
_SECTION = re.compile(r"^([一二三四五六])、(.+)$")
_ACTOR = r"(?:機車|行人|車輛|[ABC])"
_SHARE = re.compile(rf"({_ACTOR})車?(?:負|分攤肇責|分攤)(\d+)%")
_GAP = re.compile(r"(車輛|行人|機車)[^，。%；\dA-Z車]{0,8}負(\d+)%")
_STATUTE = re.compile(r"參考法規[:：](.*)")
_WORD = re.compile(
    r'<word xMin="([0-9.]+)" yMin="([0-9.]+)" xMax="[0-9.]+"[^>]*>([^<]*)</word>'
)


def _words(pdf: Path, page: int) -> list[tuple[float, float, str]]:
    raw = subprocess.check_output(
        ["pdftotext", "-bbox", "-f", str(page), "-l", str(page), str(pdf), "-"],
        text=True,
    )
    return [(float(y), float(x), text) for x, y, text in _WORD.findall(raw)]


def _lines(words: list[tuple[float, float, str]], min_x: float) -> list[list[tuple[float, str]]]:
    lines: list[list[tuple[float, str]]] = []
    anchor = None
    for y, x, text in sorted(words):
        structural = bool(_ITEM.fullmatch(text) or _SECTION.match(text) or text.startswith("肆、") or "肇事車輛" in text)
        if x < min_x and not structural:
            continue
        if anchor is None or abs(y - anchor) > 4:
            lines.append([(x, text)])
            anchor = y
        else:
            lines[-1].append((x, text))
    return lines


def _join(parts: list[tuple[float, str]], min_x: float) -> str:
    ordered = sorted(parts)
    kept: list[str] = []
    for index, (x, text) in enumerate(ordered):
        if re.fullmatch(r"[ABC]", text):
            if index + 1 < len(ordered):
                nxt_x, nxt = ordered[index + 1]
                if nxt.startswith("車") and nxt_x - x < 20:
                    kept.append(text)
            continue
        if x >= min_x:
            kept.append(text)
    return "".join(kept)


def _normalize(text: str) -> str:
    text = re.sub(r"\s+", "", text)
    text = re.sub(r"-\d+-", "", text)
    return text.replace("％", "%").replace("：", ":")


def _statute_and_body(text: str) -> tuple[str, str]:
    match = _STATUTE.search(text)
    if not match:
        return text, ""
    statute = match.group(1).split("◎")[0]
    return text[:match.start()], statute


def _chunks(text: str) -> list[str]:
    parts = re.split(r"(?=(?:(?<=^)|(?<=[。；]))(?:\d+\.|\(\d+\)))", text)
    chunks = []
    for part in parts:
        for piece in re.split(r"(?=倘|否則|若交通|如車輛|如[ABC]車)", part):
            buf = ""
            for bit in piece.split("；"):
                buf = f"{buf}；{bit}" if buf else bit
                if re.search(r"\d+%", buf):
                    chunks.append(buf)
                    buf = ""
    return [chunk for chunk in chunks if re.search(r"\d+%", chunk)]


def _actors_in(text: str) -> list[str]:
    found = []
    for actor in re.findall(r"機車|行人|(?<![車])車輛|[ABC](?=車)", text):
        if actor not in found:
            found.append(actor)
    for left, right in re.findall(r"([ABC])、([ABC])二車", text):
        for actor in (left, right):
            if actor not in found:
                found.append(actor)
    return found


def _shares(text: str) -> list[dict[str, int | str]]:
    found = [(actor, int(amount)) for actor, amount in _SHARE.findall(text)]
    known = {actor for actor, _ in found}
    found.extend((actor, int(amount)) for actor, amount in _GAP.findall(text) if actor not in known)
    bare = re.search(r"，負(\d+)%肇責", text)
    if bare:
        named = [actor for actor in _actors_in(text[:bare.start()]) if actor not in {a for a, _ in found}]
        if named:
            found.insert(0, (named[-1], int(bare.group(1))))
    if len(found) == 1 and found[0][1] == 100:
        others = [actor for actor in _actors_in(text) if actor != found[0][0]]
        return [{"actor": found[0][0], "percentage": 100}, *({"actor": actor, "percentage": 0} for actor in others)]
    return [{"actor": actor, "percentage": amount} for actor, amount in found]


def _when(text: str) -> str:
    match = re.match(r"^(?:倘[^，。；]*|否則|若交通壅塞[^，。；]*|如(?:車輛|[ABC]車)[^，。；]*)", text)
    return match.group(0) if match else ""


def _rows_from_block(section: str, item: str, page: int, block: str) -> list[dict]:
    rows = []
    normalized = _normalize(block)
    for chunk in _chunks(normalized):
        body, statute = _statute_and_body(chunk)
        body = re.sub(r"^\([一二三四五六七八九十]+\)", "", body).strip("；。，")
        if not body:
            continue
        rows.append({
            "id": f"{section}-{item}-{len(rows) + 1}",
            "section": section,
            "item": item,
            "page": page,
            "when": _when(body),
            "text": body,
            "shares": _shares(body),
            "statute": statute,
        })
    actors = [actor for actor in _actors_in(normalized) if actor in "ABC"]
    for row in rows:
        if len(row["shares"]) == 1 and row["shares"][0]["percentage"] == 100 and len(actors) == 2:
            other = next(actor for actor in actors if actor != row["shares"][0]["actor"])
            row["shares"].append({"actor": other, "percentage": 0})
    shared = next((row["statute"] for row in reversed(rows) if row["statute"]), "")
    if shared and all(not row["statute"] or row["statute"] == shared for row in rows):
        for row in rows:
            row["statute"] = row["statute"] or shared
    return rows


def _column_block(parts_list: list[list[tuple[float, str]]], low: float, high: float) -> str:
    text = ""
    for parts in parts_list:
        ordered = sorted((x, word) for x, word in parts if low <= x < high)
        for index, (x, word) in enumerate(ordered):
            if word in {"內環與外環", "環內與環外"}:
                continue
            if re.fullmatch(r"[ABC]", word):
                if index + 1 < len(ordered) and ordered[index + 1][1].startswith("車") and ordered[index + 1][0] - x < 20:
                    text += word
                continue
            text += word
    return text


def build_allocation_index(pdf: Path | None = None) -> dict:
    pdf = pdf or _pinned_pdf()
    page_count = _pdf_page_count(pdf)
    section = ""
    rows: list[dict] = []
    current: dict | None = None

    def flush() -> None:
        nonlocal current
        if not current:
            return
        parsed = _rows_from_block(current["section"], current["item"], current["page"], current["text"])
        if not parsed:
            raise ValueError(f"No outcome on page {current['page']} {current['section']} {current['item']}")
        rows.extend(parsed)
        current = None

    for page in range(1, page_count + 1):
        words = _words(pdf, page)
        preview = "".join(text for _, _, text in words)
        if ("路權認定原則" in preview and "肇責分攤" not in preview) or "同業分攤" in preview[:80]:
            flush()
            continue
        if "未讓圓" in preview and "環內B車先行" in _normalize(preview):
            flush()
            saved = section
            section = "圓環"
            bands = _lines(words, 0)
            for low, high, label in ((70, 280, "無號誌圓環"), (280, 900, "多車道圓環")):
                current = {"section": section, "item": label, "page": page, "text": _column_block(bands, low, high)}
                flush()
            section = saved
            continue
        split_y = next((y for y, _, text in words if text.startswith("肆、")), None)
        bands = []
        if split_y is None:
            bands.append(_lines(words, 90 if section == "行人" else 250))
        else:
            bands.append(_lines([word for word in words if word[0] < split_y], 90))
            bands.append(_lines([word for word in words if word[0] >= split_y], 250))
        lines = [line for band in bands for line in band]
        for parts in lines:
            whole = "".join(word for _, word in sorted(parts))
            if "肇事車輛與行人" in whole:
                flush()
                section = "行人"
                continue
            if whole.startswith("肆、"):
                flush()
                section = "高速公路"
                continue
            match = _SECTION.match(whole)
            if match and "事故" in match.group(2):
                flush()
                section = match.group(2).rstrip("：")
                continue
            if not section:
                continue
            marker = next((text for _, text in parts if _ITEM.fullmatch(text)), "")
            content = _join(parts, 90 if section == "行人" else 250)
            if marker:
                flush()
                current = {"section": section, "item": marker, "page": page, "text": content}
            elif current and content and "圖例" not in content and "分攤比例" not in content:
                current["text"] += content
    flush()

    for row in rows:
        total = sum(int(share["percentage"]) for share in row["shares"])
        if total != 100 or not row["text"] or re.search(r"[ABC]{2,}車", row["text"]):
            raise ValueError(f"Unparsed allocation row {row['id']} on page {row['page']}: {row['text'][:80]}")
    return {
        "pdf_sha256": PDF_SHA256,
        "page_count": page_count,
        "excluded": [
            "Pages 1–5 state general arithmetic, not an accident-type row.",
            "The lane-count note explains how to apply the unsigned-intersection rows.",
            "Section 伍 states industry settlement practice, not an accident-type row.",
        ],
        "rows": rows,
    }


def write_allocation_index(target: Path, pdf: Path | None = None) -> dict:
    index = build_allocation_index(pdf)
    target.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return index


if __name__ == "__main__":
    destination = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    built = build_allocation_index()
    if destination:
        destination.write_text(json.dumps(built, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(built['rows'])} rows")
