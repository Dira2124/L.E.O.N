from __future__ import annotations

import io
import re
from datetime import date
from typing import Any

import pymupdf
from docx import Document

from app.services.ai import AIServiceError

_MAX_UPLOAD_BYTES = 12 * 1024 * 1024
_MAX_EXTRACTED_CHARACTERS = 80_000
_ALLOWED_SUFFIXES = {".pdf", ".docx", ".txt"}
_DAY_MAP = {"mon": "Monday", "monday": "Monday", "tue": "Tuesday", "tues": "Tuesday", "tuesday": "Tuesday", "wed": "Wednesday", "wednesday": "Wednesday", "thu": "Thursday", "thur": "Thursday", "thurs": "Thursday", "thursday": "Thursday", "fri": "Friday", "friday": "Friday", "sat": "Saturday", "saturday": "Saturday", "sun": "Sunday", "sunday": "Sunday"}
_MONTHS = {name.lower(): number for number, name in enumerate(("", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")) if name}


def _clean(value: str | None) -> str:
    return re.sub(r"\s+", " ", value or "").strip(" \t|•·-:")


def _read_document(filename: str, data: bytes) -> tuple[str, list[list[list[str]]]]:
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix not in _ALLOWED_SUFFIXES:
        raise AIServiceError(415, "Please upload a PDF, Word document (.docx), or plain-text file.")
    tables: list[list[list[str]]] = []
    try:
        if suffix == ".pdf":
            with pymupdf.open(stream=data, filetype="pdf") as pdf:
                if pdf.needs_pass:
                    raise AIServiceError(422, "This PDF is password-protected. Please upload an unlocked copy.")
                pages = []
                for page in pdf:
                    pages.append(page.get_text("text", sort=True))
                    try:
                        for table in page.find_tables().tables:
                            rows = [[_clean(cell) for cell in row] for row in table.extract()]
                            if rows:
                                tables.append(rows)
                    except Exception:
                        pass
                text = "\n".join(pages)
        elif suffix == ".docx":
            doc = Document(io.BytesIO(data))
            text = "\n".join([p.text for p in doc.paragraphs])
            for table in doc.tables:
                tables.append([[_clean(cell.text) for cell in row.cells] for row in table.rows])
        else:
            text = data.decode("utf-8-sig")
    except AIServiceError:
        raise
    except Exception:
        raise AIServiceError(422, "LEON couldn't read that document. Please check the file and try again.") from None
    text = text.strip()
    if not text:
        raise AIServiceError(422, "No readable text was found. Scanned PDFs need OCR before they can be imported.")
    return text[:_MAX_EXTRACTED_CHARACTERS], tables


def _year_from_text(text: str) -> int | None:
    match = re.search(r"\b(?:Winter|Spring|Fall|Summer)\s+(20\d{2})\b", text, re.I)
    if not match:
        match = re.search(r"\bPublished\s+[A-Z][a-z]+\s+\d{1,2},\s*(20\d{2})", text)
    return int(match.group(1)) if match else None


def _date_value(raw: str, year: int | None) -> str | None:
    raw = _clean(raw)
    full = re.search(r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b", raw, re.I)
    numeric = re.search(r"\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b", raw)
    try:
        if numeric:
            return date(int(numeric.group(1)), int(numeric.group(2)), int(numeric.group(3))).isoformat()
        if full:
            y = int(full.group(3)) if full.group(3) else year
            if y is None:
                return None
            return date(y, _MONTHS[full.group(1).lower()], int(full.group(2))).isoformat()
    except ValueError:
        return None
    return None


def _time_range(raw: str) -> tuple[str, str] | None:
    match = re.search(r"(\d{1,2}:?\d{0,2}\s*(?:AM|PM))\s*(?:-|–|to)\s*(\d{1,2}:?\d{0,2}\s*(?:AM|PM))", raw, re.I)
    if not match:
        return None
    def convert(value: str) -> str | None:
        m = re.fullmatch(r"(\d{1,2})(?::?(\d{2}))?\s*(AM|PM)", value.strip(), re.I)
        if not m: return None
        hour, minute, mer = int(m.group(1)), int(m.group(2) or 0), m.group(3).upper()
        if not 1 <= hour <= 12 or minute > 59: return None
        hour = hour % 12 + (12 if mer == "PM" else 0)
        return f"{hour:02d}:{minute:02d}"
    start, end = convert(match.group(1)), convert(match.group(2))
    return (start, end) if start and end and end > start else None


def _extract_course(text: str) -> dict[str, Any]:
    code_match = re.search(r"\b([A-Z]{2,6})\s*(\d{2,4}[A-Z]?)\s+(?:Winter|Spring|Fall|Summer)\s+20\d{2}\s*\n\s*([^\n]+)", text, re.I)
    if not code_match:
        code_match = re.search(r"\b([A-Z]{2,6})\s*(\d{2,4}[A-Z]?)\s*\n\s*([^\n]+)", text)
    section_match = re.search(r"\bSection\s+([0-9]{3})\b", text, re.I)
    instructor_match = re.search(r"\b([A-Z][a-z]+\s+[A-Z][a-z]+)\b", text[text.find("Class Schedule"):text.find("Instructional Team")] if "Class Schedule" in text and "Instructional Team" in text else "")
    return {
        "course_code": f"{code_match.group(1).upper()} {code_match.group(2)}" if code_match else None,
        "title": _clean(code_match.group(3)) if code_match else None,
        "section": section_match.group(1) if section_match else None,
        "sections": [],
        "instructor": instructor_match.group(1) if instructor_match else None,
    }


def _schedule_tables(tables: list[list[list[str]]], year: int | None) -> tuple[list[dict[str, Any]], list[str]]:
    meetings: list[dict[str, Any]] = []
    sections: set[str] = set()
    for table in tables:
        if not table:
            continue
        header = " ".join(cell.lower() for cell in table[0])
        if not all(term in header for term in ("course", "meet", "time")):
            continue
        for row in table[1:]:
            joined = " ".join(row)
            course = re.search(r"\b([A-Z]{2,6})\s*(\d{2,4}[A-Z]?)\s+(\d{3})\b", joined)
            if not course:
                continue
            section = course.group(3)
            sections.add(section)
            day_cell = next((cell for cell in row if re.search(r"\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)", cell, re.I)), "")
            time_cell = next((cell for cell in row if _time_range(cell)), "")
            date_cell = next((cell for cell in row if re.search(r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)", cell, re.I)), "")
            location = next((cell for cell in row if re.fullmatch(r"[A-Z]{1,5}\s*\d{3,5}", cell.strip())), None)
            time_range = _time_range(time_cell)
            start_date = _date_value(date_cell.split("-")[0], year)
            end_date = _date_value(date_cell.split("-")[-1], year) if "-" in date_cell else None
            days = re.findall(r"Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?", day_cell, re.I)
            if not time_range or not start_date or not days:
                continue
            course_type = "Tutorial" if "[TUT]" in joined.upper() else "Lecture"
            for raw_day in days:
                weekday = _DAY_MAP[raw_day.lower()]
                meetings.append({
                    "title": f"{course_type} · Section {section}",
                    "description": None, "weekday": weekday,
                    "start_time": time_range[0], "end_time": time_range[1],
                    "location": location, "start_date": start_date, "end_date": end_date,
                    "section": section,
                })
    return meetings, sorted(sections)



def _schedule_from_text(text: str, year: int | None) -> tuple[list[dict[str, Any]], list[str], str | None]:
    """Fallback for visually aligned PDF schedules whose grid is not detected as a table."""
    lines = [_clean(line) for line in text.splitlines() if _clean(line)]
    meetings: list[dict[str, Any]] = []
    sections: set[str] = set()
    instructor: str | None = None
    for index, line in enumerate(lines):
        course = re.search(r"\\b[A-Z]{2,6}\\s*\\d{2,4}[A-Z]?\\s+(\\d{3})\\s*\\[(LEC|TUT)\\]", line, re.I)
        if not course:
            continue
        section, kind = course.group(1), course.group(2).upper()
        sections.add(section)
        window = lines[index + 1:index + 8]
        day_line = next((value for value in window if re.search(r"\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)", value, re.I)), "")
        time_line = next((value for value in window if _time_range(value)), "")
        date_line = next((value for value in window if re.search(r"\\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)", value, re.I) and "-" in value), "")
        location = next((value for value in window if re.fullmatch(r"[A-Z]{1,5}\\s*\\d{3,5}", value)), None)
        time_range = _time_range(time_line)
        start_date = _date_value(date_line.split("-")[0], year) if date_line else None
        end_date = _date_value(date_line.split("-")[-1], year) if date_line else None
        day_tokens = re.findall(r"Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?", day_line, re.I)
        if time_range and start_date and day_tokens:
            for token in day_tokens:
                meetings.append({
                    "title": f"{'Tutorial' if kind == 'TUT' else 'Lecture'} · Section {section}",
                    "description": None, "weekday": _DAY_MAP[token.lower()],
                    "start_time": time_range[0], "end_time": time_range[1],
                    "location": location, "start_date": start_date, "end_date": end_date,
                    "section": section,
                })
        # Instructor name is generally the last proper-name line in this row's text block.
        for value in window:
            if re.fullmatch(r"[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?\\s+[A-Z][a-z]+(?:[-'][A-Z]?[a-z]+)?", value):
                if value.lower() not in {"class schedule", "instructional team"}:
                    instructor = instructor or value
    return meetings, sorted(sections), instructor

def _assessment_and_reading_tables(tables: list[list[list[str]]], year: int | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    exams: list[dict[str, Any]] = []
    assignments: list[dict[str, Any]] = []
    readings: list[dict[str, Any]] = []
    for table in tables:
        if not table: continue
        header = " ".join(cell.lower() for cell in table[0])
        if "component" in header and "due date" in header:
            for row in table[1:]:
                if len(row) < 2: continue
                name, due = _clean(row[0]), _clean(row[1])
                if not name: continue
                item = {"title": name, "description": None, "due_on": _date_value(due, year)}
                if re.search(r"midterm|final|exam", name, re.I):
                    exams.append(item)
                elif re.search(r"quiz", name, re.I):
                    item["description"] = f"Scheduled: {due}"
                    assignments.append(item)
                else:
                    assignments.append(item)
        elif "title" in header and "required" in header and "price" in header:
            for row in table[1:]:
                name = _clean(row[0]) if row else ""
                if name and name.lower() not in {"title / name", "name"}:
                    readings.append({"title": name, "description": "Course reading/material listed in the outline.", "due_on": None})
    # Deduplicate exact table repeats.
    def unique(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        result, seen = [], set()
        for item in items:
            key = (item["title"].lower(), item["due_on"])
            if key not in seen:
                seen.add(key); result.append(item)
        return result
    return unique(assignments), unique(exams), unique(readings)



def _class_plan_readings(tables: list[list[list[str]]], year: int | None) -> list[dict[str, Any]]:
    """Extract dated reading assignments from class-plan tables, including page-split continuations."""
    readings: list[dict[str, Any]] = []
    in_class_plan = False
    for table in tables:
        if not table:
            continue
        header = " ".join(_clean(cell).lower() for cell in table[0])
        is_header = "date" in header and "content" in header and "reading" in header
        if is_header:
            in_class_plan = True
            rows = table[1:]
        elif in_class_plan and len(table[0]) >= 4:
            # PDF table extraction often loses the repeated header on the next page.
            rows = table
        else:
            if in_class_plan and ("title" in header or "component" in header or "required" in header):
                in_class_plan = False
            continue

        for row in rows:
            if len(row) < 4:
                continue
            date_lines = [_clean(value) for value in str(row[1] or "").splitlines() if _clean(value)]
            content_lines = [_clean(value) for value in str(row[2] or "").splitlines() if _clean(value)]
            reading_lines = [_clean(value) for value in str(row[3] or "").splitlines() if _clean(value)]
            if not date_lines or not reading_lines:
                continue
            # Each reading line normally aligns with the same-index date/content line.
            # A single merged reading cell applies to the first scheduled class in that row.
            for index, raw_reading in enumerate(reading_lines):
                if not raw_reading or not re.search(r"\\d", raw_reading):
                    continue
                content_index = index
                if len(reading_lines) == 1 and len(content_lines) > 1:
                    content_index = next((i for i, value in enumerate(content_lines) if not re.search(r"reading week|test|midterm|final exam|^video:", value, re.I)), 0)
                date_text = date_lines[min(content_index, len(date_lines) - 1)]
                due_on = _date_value(date_text, year)
                if not due_on:
                    continue
                topic = content_lines[min(content_index, len(content_lines) - 1)] if content_lines else "Course reading"
                if re.search(r"reading week|test|midterm|final exam|^video:", topic, re.I):
                    continue
                topic = re.sub(r"^\\s*\\d+\\s*:\\s*", "", topic).strip()
                pages = re.sub(r"\\s+", " ", raw_reading).strip(" ;,")
                readings.append({
                    "title": f"Read pages {pages}" + (f" — {topic}" if topic else ""),
                    "description": f"Assigned reading for {topic}. Textbook: Geosystems: An Introduction to Physical Geography. Pages {pages}.",
                    "due_on": due_on,
                })
    unique: list[dict[str, Any]] = []
    seen: set[tuple[str, str | None]] = set()
    for item in readings:
        key = (item["title"].lower(), item["due_on"])
        if key not in seen:
            seen.add(key)
            unique.append(item)
    return unique


def extract_course_outline(filename: str, data: bytes) -> dict[str, Any]:
    if len(data) > _MAX_UPLOAD_BYTES:
        raise AIServiceError(413, "That file is too large. Please keep course outlines under 12 MB.")
    text, tables = _read_document(filename, data)
    year = _year_from_text(text)
    course = _extract_course(text)
    meetings, sections = _schedule_tables(tables, year)
    text_meetings, text_sections, schedule_instructor = _schedule_from_text(text, year)
    if not meetings:
        meetings = text_meetings
    sections = sorted(set(sections) | set(text_sections))
    course["sections"] = sections
    if schedule_instructor:
        course["instructor"] = schedule_instructor
    assignments, exams, readings = _assessment_and_reading_tables(tables, year)
    # The textbook table identifies the source; the class plan supplies the actual dated page assignments.\n    scheduled_readings = _class_plan_readings(tables, year)\n    if scheduled_readings:\n        readings = scheduled_readings\n    uncertainties: list[str] = []
    if not tables:
        uncertainties.append("No structured tables were detected. This outline may need manual review.")
    if not meetings:
        uncertainties.append("No complete recurring class schedule was confidently identified.")
    if year is None and any(re.search(r"\bJan|Feb|Mar|Apr\b", " ".join(cell for row in table for cell in row), re.I) for table in tables):
        uncertainties.append("The term year was not explicit, so schedule dates were not inferred.")
    if not course["title"]:
        uncertainties.append("Course title was not confidently identified. Please enter it before importing.")
    return {
        "course": course,
        "assignments": assignments,
        "readings": readings,
        "class_meetings": meetings,
        "exams": exams,
        "uncertainties": uncertainties,
    }
