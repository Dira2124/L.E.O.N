from __future__ import annotations

import io
import re
from datetime import date
from typing import Any

import pymupdf
from docx import Document


_MONTHS = {
    name.lower(): number
    for number, names in enumerate(
        ((), ("Jan", "January"), ("Feb", "February"), ("Mar", "March"),
         ("Apr", "April"), ("May", "May"), ("Jun", "June"),
         ("Jul", "July"), ("Aug", "August"), ("Sep", "September"),
         ("Oct", "October"), ("Nov", "November"), ("Dec", "December")),
        start=0,
    )
    for name in names
}


def _clean(value: str | None) -> str:
    return re.sub(r"\s+", " ", value or "").strip(" \t|•·-:")


def _date_value(raw: str, default_year: int | None) -> str | None:
    value = _clean(raw)
    iso = re.search(r"\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b", value)
    month = re.search(
        r"\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
        r"Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
        r"\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b",
        value,
        re.I,
    )
    try:
        if iso:
            return date(int(iso.group(1)), int(iso.group(2)), int(iso.group(3))).isoformat()
        if month:
            year = int(month.group(3)) if month.group(3) else default_year
            if year is None:
                return None
            return date(year, _MONTHS[month.group(1).lower()], int(month.group(2))).isoformat()
    except ValueError:
        return None
    return None


def _read_text(filename: str, data: bytes) -> tuple[str, list[list[list[str]]]]:
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    tables: list[list[list[str]]] = []
    if suffix == ".pdf":
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise ValueError("This PDF is password-protected. Upload an unlocked copy.")
            pages: list[str] = []
            for page in pdf:
                pages.append(page.get_text("text", sort=True))
                try:
                    for table in page.find_tables().tables:
                        rows = [[_clean(cell) for cell in row] for row in table.extract()]
                        if rows:
                            tables.append(rows)
                except Exception:
                    # Text extraction remains useful when a PDF has no detectable tables.
                    pass
            return "\n".join(pages), tables
    if suffix == ".docx":
        doc = Document(io.BytesIO(data))
        text = "\n".join(paragraph.text for paragraph in doc.paragraphs)
        for table in doc.tables:
            tables.append([[_clean(cell.text) for cell in row.cells] for row in table.rows])
        return text, tables
    if suffix == ".txt":
        return data.decode("utf-8-sig"), tables
    raise ValueError("Please upload a PDF, Word document (.docx), or plain-text file.")


def _course_details(text: str, tables: list[list[list[str]]]) -> dict[str, Any]:
    lines = [_clean(line) for line in text.splitlines() if _clean(line)]
    course_code: str | None = None
    title: str | None = None

    for table in tables:
        for row in table:
            if len(row) >= 2 and _clean(row[0]).lower() in {"course", "course title"}:
                candidate = _clean(row[1])
                if candidate:
                    title = candidate
                    break
        if title:
            break

    code_line = next(
        (line for line in lines if re.search(r"\b[A-Z]{2,6}\s*\d{2,4}[A-Z]?\s*[—–-]", line)),
        "",
    )
    if code_line:
        match = re.search(r"\b([A-Z]{2,6})\s*(\d{2,4}[A-Z]?)\s*[—–-]\s*(.+)$", code_line)
        if match:
            course_code = f"{match.group(1).upper()} {match.group(2).upper()}"
            if not title:
                title = _clean(match.group(3))

    if not title:
        for line in lines:
            match = re.search(r"\b(?:Course title|Course)\s*:?\s+(.+)$", line, re.I)
            if match:
                candidate = _clean(match.group(1))
                candidate = re.split(r"\s+(?:Delivery|Start date|Target date|Daily commitment|Status|Credential|Use)\b", candidate, maxsplit=1, flags=re.I)[0].strip()
                if len(candidate) >= 5 and not candidate.lower().startswith(("delivery", "start date", "target date")):
                    title = candidate
                    break

    if not title:
        # Some exported course-plan PDFs put the course value on the line after the label.
        for index, line in enumerate(lines[:-1]):
            if line.lower() in {"course", "course title"}:
                candidate = lines[index + 1]
                if len(candidate) >= 5 and not candidate.lower().startswith(("delivery", "start date")):
                    title = candidate
                    break

    if not title:
        # Recognize common learning-plan title patterns without relying on the filename.
        candidate = next(
            (line for line in lines if re.search(r"freecodecamp.*python.*certification|python certification", line, re.I)),
            None,
        )
        if candidate:
            title = candidate

    return {
        "course_code": course_code,
        "title": title,
        "section": None,
        "sections": [],
        "instructor": None,
    }


def _year_from_text(text: str) -> int | None:
    match = re.search(r"\b20\d{2}\b", text[:5000])
    return int(match.group(0)) if match else None


def _plan_from_tables(tables: list[list[list[str]]], year: int | None) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for table in tables:
        if not table:
            continue
        header = " ".join(_clean(cell).lower() for cell in table[0])
        if not ("day" in header and ("focus" in header or "section" in header) and ("activity" in header or "topic" in header)):
            continue
        for row in table[1:]:
            if len(row) < 3:
                continue
            first = _clean(row[0])
            focus = _clean(row[1])
            activities = _clean(row[2])
            milestone = _clean(row[3]) if len(row) > 3 else ""
            if not (first or focus or activities):
                continue
            day_match = re.search(r"Day\s*(\d+)", first, re.I)
            day_label = f"Day {day_match.group(1)}" if day_match else first
            due_on = _date_value(first, year)
            title = " — ".join(part for part in (day_label, focus) if part)
            description = "\n".join(part for part in (activities, ("Milestone: " + milestone) if milestone else "") if part)
            if title:
                items.append({"title": title, "description": description or None, "due_on": due_on})
    return items


def _plan_from_headings(text: str, year: int | None) -> list[dict[str, Any]]:
    lines = [_clean(line) for line in text.splitlines()]
    starts: list[tuple[int, int, str, str | None]] = []
    pattern = re.compile(
        r"^DAY\s+(\d+)\s*[—–-]\s*(?:[A-Z]{2,9},?\s+)?"
        r"([A-Z][a-z]{2,8})\.?\s+(\d{1,2})\s*\|\s*(.+)$",
        re.I,
    )
    for index, line in enumerate(lines):
        match = pattern.match(line)
        if match:
            day_number = int(match.group(1))
            month_day = f"{match.group(2)} {match.group(3)}"
            starts.append((index, day_number, _clean(match.group(4)), _date_value(month_day, year)))

    items: list[dict[str, Any]] = []
    for position, (line_index, day_number, focus, due_on) in enumerate(starts):
        end = starts[position + 1][0] if position + 1 < len(starts) else len(lines)
        detail_lines: list[str] = []
        milestone = ""
        for line in lines[line_index + 1:end]:
            if not line or re.match(r"^(LEON\s*\||Page\s+\d+|DAY / DATE)", line, re.I):
                continue
            if re.match(r"^Deliverable:", line, re.I):
                milestone = line
                continue
            if re.match(r"^(DAY\s+\d+|LEON\s*\|)", line, re.I):
                continue
            if re.match(r"^(Daily study routine|LEON task setup|Alignment and limitations|Resume / co-op evidence|Sources and planning assumptions|Required Projects|Required Materials and Technologies|Assessments and Activities|Completion Criteria|Course Link and Notes)$", line, re.I):
                break
            detail_lines.append(line.lstrip("•-– ").strip())
        description = "\n".join(part for part in detail_lines + ([milestone] if milestone else []) if part)
        items.append({
            "title": f"Day {day_number} — {focus}",
            "description": description or None,
            "due_on": due_on,
        })
    return items


def extract_learning_plan(filename: str, data: bytes) -> dict[str, Any] | None:
    """Extract course and dated study-plan tasks from structured learning-plan documents.

    Return None for ordinary syllabi so the existing course-outline parser can handle them.
    """
    try:
        text, tables = _read_text(filename, data)
    except Exception as error:
        raise ValueError(str(error)) from None

    if not text.strip():
        raise ValueError("No readable text was found in this document. Scanned PDFs need OCR.")

    is_learning_plan = bool(re.search(
        r"learning plan|study plan|course plan|certification plan|plan period|plan window|daily study commitment|course preparation",
        text,
        re.I,
    ))
    if not is_learning_plan:
        return None

    year = _year_from_text(text)
    course = _course_details(text, tables)
    study_plan = _plan_from_tables(tables, year)
    if not study_plan:
        study_plan = _plan_from_headings(text, year)

    uncertainties: list[str] = []
    if not course["title"]:
        uncertainties.append("Course title was not confidently identified. Enter it before importing.")
    if not study_plan:
        uncertainties.append("No dated study-plan milestones were detected. You can still create the course manually.")

    return {
        "course": course,
        "assignments": [],
        "readings": [],
        "class_meetings": [],
        "exams": [],
        "study_plan": study_plan,
        "uncertainties": uncertainties,
    }
