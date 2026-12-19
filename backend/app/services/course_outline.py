from __future__ import annotations

import io
import re
from datetime import date
from typing import Any

import fitz
from docx import Document

from app.services.ai import AIServiceError

_MAX_UPLOAD_BYTES = 12 * 1024 * 1024
_MAX_EXTRACTED_CHARACTERS = 80_000
_ALLOWED_SUFFIXES = {".pdf", ".docx", ".txt"}

_DATE_PATTERNS = (
    re.compile(r"\b(?P<year>20\d{2})[-/](?P<month>0?[1-9]|1[0-2])[-/](?P<day>0?[1-9]|[12]\d|3[01])\b"),
    re.compile(r"\b(?P<month>0?[1-9]|1[0-2])/(?P<day>0?[1-9]|[12]\d|3[01])/(?P<year>20\d{2})\b"),
    re.compile(r"\b(?P<month_name>January|February|March|April|May|June|July|August|September|October|November|December)\s+(?P<day>\d{1,2})(?:st|nd|rd|th)?[,]?\s+(?P<year>20\d{2})\b", re.I),
    re.compile(r"\b(?P<day>\d{1,2})(?:st|nd|rd|th)?\s+(?P<month_name>January|February|March|April|May|June|July|August|September|October|November|December)[,]?\s+(?P<year>20\d{2})\b", re.I),
)
_MONTHS = {name.lower(): number for number, name in enumerate(
    ("", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
) if name}


def _normalise_date(match: re.Match[str]) -> str | None:
    values = match.groupdict()
    try:
        if values.get("month_name"):
            month = _MONTHS[values["month_name"].lower()]
        else:
            month = int(values["month"])
        return date(int(values["year"]), month, int(values["day"])).isoformat()
    except (KeyError, TypeError, ValueError):
        return None


def _extract_text(filename: str, data: bytes) -> str:
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix not in _ALLOWED_SUFFIXES:
        raise AIServiceError(415, "Please upload a PDF, Word document (.docx), or plain-text file.")

    try:
        if suffix == ".pdf":
            with fitz.open(stream=data, filetype="pdf") as pdf:
                if pdf.needs_pass:
                    raise AIServiceError(422, "This PDF is password-protected. Please upload an unlocked copy.")
                pieces: list[str] = []
                for page in pdf:
                    pieces.append(page.get_text("text", sort=True))
                    # Include table cell text where PyMuPDF's table detector finds a table.
                    try:
                        tables = page.find_tables()
                        for table in tables.tables:
                            for row in table.extract():
                                pieces.append(" | ".join((cell or "").strip() for cell in row))
                    except Exception:
                        # Table detection is layout-dependent; ordinary page text remains usable.
                        pass
                text = "\n".join(pieces)
        elif suffix == ".docx":
            document = Document(io.BytesIO(data))
            pieces = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                for row in table.rows:
                    pieces.append(" | ".join(cell.text.strip().replace("\n", " ") for cell in row.cells))
            text = "\n".join(pieces)
        else:
            text = data.decode("utf-8-sig")
    except AIServiceError:
        raise
    except Exception:
        raise AIServiceError(422, "LEON couldn't read that document. Please check the file and try again.") from None

    text = text.strip()
    if not text:
        raise AIServiceError(422, "No readable text was found. Scanned PDFs need OCR before they can be imported.")
    return text[:_MAX_EXTRACTED_CHARACTERS]


def _clean_line(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip(" \t|•·-:")


def _date_in(value: str) -> str | None:
    for pattern in _DATE_PATTERNS:
        match = pattern.search(value)
        if match:
            return _normalise_date(match)
    return None


def _section_for(line: str) -> str | None:
    value = _clean_line(line).lower()
    if re.search(r"\b(assignment|assessment|coursework|project|homework|quiz|exam|test|midterm|final)\b", value):
        return "assessments"
    if re.search(r"\b(reading|readings|textbook|articles|resources)\b", value):
        return "readings"
    if re.search(r"\b(schedule|class meeting|lecture time|meeting time|weekly timetable)\b", value):
        return "meetings"
    return None


def _course_metadata(lines: list[str]) -> dict[str, str | None]:
    course: dict[str, str | None] = {"course_code": None, "title": None, "section": None, "instructor": None}
    for line in lines[:100]:
        clean = _clean_line(line)
        if not clean:
            continue
        match = re.search(r"\b([A-Z]{2,6}\s?\d{2,4}[A-Z]?)\b(?:\s*[-:|]\s*|\s+)(.{3,100})", clean)
        if match and not course["course_code"]:
            course["course_code"] = re.sub(r"\s+", " ", match.group(1)).strip()
            candidate = _clean_line(match.group(2))
            if candidate and not re.search(r"\b(section|instructor|professor)\b", candidate, re.I):
                course["title"] = candidate
        for key, pattern in (
            ("instructor", r"^(?:instructor|professor|course instructor)\s*[:\-]\s*(.+)$"),
            ("section", r"^(?:section|lecture section)\s*[:\-]\s*(.+)$"),
            ("title", r"^(?:course title|course name)\s*[:\-]\s*(.+)$"),
        ):
            found = re.match(pattern, clean, re.I)
            if found and not course[key]:
                course[key] = _clean_line(found.group(1))
    return course


def _assessment_from_line(line: str, due_on: str | None) -> dict[str, Any] | None:
    clean = _clean_line(line)
    if len(clean) < 4 or len(clean) > 240:
        return None
    if re.match(r"^(assignment|assessment|exam|quiz|project|midterm|final|homework|test)\s*(?:schedule|overview|policy|weight|total)\b", clean, re.I):
        return None
    # Strip a leading table sequence/number while retaining meaningful titles.
    clean = re.sub(r"^(?:\d{1,2}[.)]\s*)", "", clean)
    title = re.split(r"\s+(?:due|deadline|submit(?:ted)?|worth|weight(?:ing)?)\s*[:\-]?\s*", clean, maxsplit=1, flags=re.I)[0]
    title = _clean_line(title)
    if not title or len(title) < 3:
        return None
    return {"title": title[:160], "description": None, "due_on": due_on}


def _extract_meeting(line: str) -> dict[str, Any] | None:
    clean = _clean_line(line)
    day_names = {
        "mon": "Monday", "monday": "Monday", "tue": "Tuesday", "tues": "Tuesday", "tuesday": "Tuesday",
        "wed": "Wednesday", "wednesday": "Wednesday", "thu": "Thursday", "thur": "Thursday", "thurs": "Thursday", "thursday": "Thursday",
        "fri": "Friday", "friday": "Friday", "sat": "Saturday", "saturday": "Saturday", "sun": "Sunday", "sunday": "Sunday",
    }
    day_match = re.search(r"\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)\b", clean, re.I)
    time_match = re.search(r"\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM))\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM))\b", clean, re.I)
    if not day_match or not time_match:
        return None

    def time_value(raw: str) -> str | None:
        found = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?\s*(AM|PM)", raw.strip(), re.I)
        if not found:
            return None
        hour, minute, meridiem = int(found.group(1)), int(found.group(2) or 0), found.group(3).upper()
        if not 1 <= hour <= 12 or minute > 59:
            return None
        hour = hour % 12 + (12 if meridiem == "PM" else 0)
        return f"{hour:02d}:{minute:02d}"

    start, end = time_value(time_match.group(1)), time_value(time_match.group(2))
    if not start or not end or end <= start:
        return None
    day = day_names[day_match.group(1).lower()]
    location = None
    location_match = re.search(r"\b(?:room|location|classroom)\s*[:#]?\s*([A-Z0-9][A-Z0-9 ._-]{0,30})", clean, re.I)
    if location_match:
        location = _clean_line(location_match.group(1))
    return {
        "title": "Class meeting",
        "description": None,
        "weekday": day,
        "start_time": start,
        "end_time": end,
        "location": location,
        "start_date": None,
        "end_date": None,
    }


def _extract_items(lines: list[str]) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    assignments: list[dict[str, Any]] = []
    exams: list[dict[str, Any]] = []
    readings: list[dict[str, Any]] = []
    meetings: list[dict[str, Any]] = []
    uncertainties: list[str] = []
    section: str | None = None
    seen: set[tuple[str, str, str | None]] = set()

    for raw in lines:
        line = _clean_line(raw)
        if not line:
            continue
        detected = _section_for(line)
        if detected and len(line) < 80:
            section = detected
            continue

        if section == "meetings":
            meeting = _extract_meeting(line)
            if meeting:
                key = (meeting["weekday"], meeting["start_time"], meeting["end_time"])
                if key not in seen:
                    meetings.append(meeting)
                    seen.add(key)
            continue

        if section not in {"assessments", "readings"}:
            continue

        due_on = _date_in(line)
        # Month/day without a year is intentionally not guessed.
        if due_on is None and re.search(r"\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}\b|\b\d{1,2}/\d{1,2}\b", line, re.I):
            uncertainties.append(f"Date needs a year or confirmation: {line[:140]}")
        if section == "assessments":
            item = _assessment_from_line(line, due_on)
            if item:
                kind = "exam" if re.search(r"\b(exam|midterm|final)\b", line, re.I) else "assignment"
                key = (kind, item["title"].lower(), due_on)
                if key not in seen:
                    (exams if kind == "exam" else assignments).append(item)
                    seen.add(key)
        else:
            item = _assessment_from_line(line, due_on)
            if item and not re.search(r"\b(readings|reading list|textbook|resources)\b", item["title"], re.I):
                key = ("reading", item["title"].lower(), due_on)
                if key not in seen:
                    readings.append(item)
                    seen.add(key)

    if not assignments and not exams and not readings and not meetings:
        uncertainties.append("The document text was extracted, but LEON could not confidently identify structured course items. Please review the document and add items manually.")
    if meetings and not any(item["start_date"] for item in meetings):
        uncertainties.append("Class days and times may have been found, but no confirmed term start/end dates were identified. Class meetings will need date confirmation before import.")
    return assignments, exams, readings, meetings, uncertainties


def extract_course_outline(filename: str, data: bytes) -> dict[str, Any]:
    if len(data) > _MAX_UPLOAD_BYTES:
        raise AIServiceError(413, "That file is too large. Please keep course outlines under 12 MB.")
    text = _extract_text(filename, data)
    lines = text.splitlines()
    course = _course_metadata(lines)
    assignments, exams, readings, meetings, uncertainties = _extract_items(lines)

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
