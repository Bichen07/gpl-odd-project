"""Resolve the pinned insurance-table rules to original text and page images."""

import hashlib
import os
from pathlib import Path
import re
import subprocess

from .paths import REPO_ROOT


PDF_SHA256 = "21a21908916c35a4dfc526ed7a9569377873e989c5117d207e781ca0ac009a8c"
DEFAULT_PDF = REPO_ROOT / "data" / "liability" / "nlia-2014-05.pdf"
_ROW = re.compile(r"^\s*\(([一二三四五六七八九十]+)\)")
_FOOTER = re.compile(r"^\s*-\d+-\s*$")
_NUMBERS = ("", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十")


def _table_row(layout, item):
    row, _, subrow = item.rsplit(".", 1)[-1].partition("(")
    marker = _NUMBERS[int(row)]
    active = False
    lines = []
    for line in layout.splitlines():
        boundary = _ROW.match(line)
        if boundary:
            if active:
                break
            active = boundary[1] == marker
        if active and not _FOOTER.fullmatch(line):
            lines.append(line)
    if not lines:
        raise ValueError(f"Could not locate PDF table row {item}")
    if subrow:
        next_subrow = re.compile(r"\b" + str(int(subrow[:-1]) + 1) + r"\s*\.\s*[A-Z]車")
        lines = lines[:next((i for i, line in enumerate(lines) if next_subrow.search(line)), len(lines))]
    return "\n".join(lines).strip()


def _pinned_pdf():
    pdf = Path(os.environ.get("NLIA_RULES_PDF", DEFAULT_PDF))
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != PDF_SHA256:
        raise ValueError("NLIA PDF does not match the catalog edition")
    return pdf


def _pdf_page_count(pdf):
    info = subprocess.check_output(["pdfinfo", str(pdf)], timeout=20, text=True, encoding="utf-8")
    match = re.search(r"^Pages:\s+(\d+)\s*$", info, re.MULTILINE)
    if not match:
        raise ValueError("NLIA PDF page count is unavailable")
    return int(match.group(1))


def _extract_pages(pdf, first, last):
    return subprocess.check_output(
        ["pdftotext", "-f", str(first), "-l", str(last), "-layout", str(pdf), "-"],
        timeout=60, text=True, encoding="utf-8",
    )


def read_full_rules(image_dir):
    """Return the full pinned PDF text and one image per page."""
    pdf = _pinned_pdf()
    page_count = _pdf_page_count(pdf)
    prefix = image_dir / "NLIA_2014_PDF_page"
    subprocess.run(
        ["pdftoppm", "-r", "120", "-png", str(pdf), str(prefix)],
        timeout=120, check=True, capture_output=True,
    )
    rendered = sorted(image_dir.glob("NLIA_2014_PDF_page-*.png"),
                      key=lambda path: int(path.stem.rsplit("-", 1)[-1]))
    if len(rendered) != page_count:
        raise ValueError("NLIA PDF page images do not match the page count")
    images = []
    for page, path in enumerate(rendered, start=1):
        named = image_dir / f"NLIA_2014_PDF_page_{page}.png"
        path.rename(named)
        images.append(str(named))
    return {
        "pdf_sha256": PDF_SHA256,
        "page_count": page_count,
        "document": _extract_pages(pdf, 1, page_count).strip(),
    }, images


def read_rule_sources(rows, image_dir):
    """Return text, original page diagrams and a source digest for the supplied rows."""
    pdf = _pinned_pdf()
    locations = {(row["sources"]["allocation"]["item"], row["sources"]["allocation"]["page"]) for row in rows}
    images = []
    layouts = {}
    for page in sorted({page for _, page in locations}):
        layouts[page] = _extract_pages(pdf, page, page)
        output = image_dir / f"NLIA_2014_PDF_page_{page}"
        subprocess.run(
            ["pdftoppm", "-f", str(page), "-l", str(page), "-r", "120",
             "-singlefile", "-png", str(pdf), str(output)],
            timeout=20, check=True, capture_output=True,
        )
        images.append(str(output.with_suffix(".png")))
    originals = {item: _table_row(layouts[page], item) for item, page in locations}
    for row in rows:
        allocation = row["sources"]["allocation"]
        if re.sub(r"\s+", "", allocation["excerpt"]) not in re.sub(r"\s+", "", originals[allocation["item"]]):
            raise ValueError(f"PDF table text does not match {allocation['item']}")
    return {
        "pdf_sha256": PDF_SHA256,
        "rows": [{"item": item, "pdf_page": page, "original": originals[item]}
                 for item, page in sorted(locations, key=lambda location: (location[1], location[0]))],
        "general_principles": _extract_pages(pdf, 3, 5).strip() if rows else "",
    }, images
