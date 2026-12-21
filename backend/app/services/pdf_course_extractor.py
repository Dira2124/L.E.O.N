from __future__ import annotations

import json
import re
from typing import Any

import httpx2
from google.genai import errors, types

from app.config import MAX_OUTPUT_TOKENS, get_gemini_config
from app.services.ai import AIServiceError
from app.services.gemini import GeminiProvider

MAX_PDF_BYTES = 20 * 1024 * 1024

EXTRACTION_PROMPT = """You are a careful academic document analyst. Read the ENTIRE attached PDF, including scanned pages, tables, images, footnotes and appendices.

Extract the course identity and every actionable academic item. Do not assume the PDF is a university syllabus: it may be a course outline, study plan, bootcamp roadmap, certification guide, assignment brief, weekly schedule or mixed document.

Return ONLY valid JSON with this exact shape:
{
  "course": {
    "name": string|null,
    "code": string|null,
    "institution": string|null,
    "term": string|null,
    "instructor": string|null,
    "description": string|null
  },
  "assignments": [
    {
      "title": string,
      "description": string|null,
      "due_date": string|null,
      "due_date_text": string|null,
      "category": "assignment"|"exam"|"quiz"|"reading"|"project"|"study_task"|"other",
      "priority": "low"|"normal"|"high",
      "page": integer|null
    }
  ],
  "course_details": [
    {"label": string, "value": string, "page": integer|null}
  ],
  "uncertainties": [string]
}

Rules:
- Include all assignments, exams, quizzes, projects, readings, labs, deliverables and explicit study milestones. A dated daily learning-plan activity is a study_task.
- Keep one distinct item per actual deliverable or milestone; do not collapse a multi-week plan into one item.
- Preserve exact dates as ISO YYYY-MM-DD only when the year/month/day are unambiguous. If the document gives a partial date or relative date, set due_date=null and preserve the exact wording in due_date_text.
- Never invent a year, date, instructor, course code, or institution.
- Include relevant grading weights, learning outcomes, prerequisites, meeting details, required materials and term information in course_details.
- If a page is image-only, visually read it. If text is unclear, report the uncertainty rather than guessing.
- Deduplicate repeated headers and repeated rows, but do not deduplicate genuinely separate deliverables.
- Use the page number where the item appears, starting at 1.
- If course name is not explicit, infer a cautious descriptive name from the document title/content and explain that inference in uncertainties.
- Return empty arrays when nothing is found, never fabricated content.
"""


def _normalise(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise AIServiceError(502, "The document extractor returned an invalid result. Please try another PDF.")

    course = payload.get("course") if isinstance(payload.get("course"), dict) else {}
    assignments = payload.get("assignments") if isinstance(payload.get("assignments"), list) else []
    details = payload.get("course_details") if isinstance(payload.get("course_details"), list) else []
    uncertainties = payload.get("uncertainties") if isinstance(payload.get("uncertainties"), list) else []

    clean_assignments: list[dict[str, Any]] = []
    seen: set[tuple[str, str | None, str | None]] = set()
    allowed_categories = {"assignment", "exam", "quiz", "reading", "project", "study_task", "other"}
    allowed_priorities = {"low", "normal", "high"}
    for raw in assignments:
        if not isinstance(raw, dict):
            continue
        title = str(raw.get("title") or "").strip()
        if not title:
            continue
        due_date = raw.get("due_date")
        if not isinstance(due_date, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", due_date):
            due_date = None
        due_text = raw.get("due_date_text")
        category = raw.get("category")
        priority = raw.get("priority")
        page = raw.get("page")
        item = {
            "title": title[:300],
            "description": str(raw["description"])[:3000] if raw.get("description") else None,
            "due_date": due_date,
            "due_date_text": str(due_text)[:200] if due_text else None,
            "category": category if category in allowed_categories else "other",
            "priority": priority if priority in allowed_priorities else "normal",
            "page": page if isinstance(page, int) and page > 0 else None,
        }
        key = (item["title"].casefold(), item["due_date"], item["due_date_text"])
        if key not in seen:
            seen.add(key)
            clean_assignments.append(item)

    clean_details = []
    for raw in details:
        if isinstance(raw, dict) and str(raw.get("label") or "").strip() and str(raw.get("value") or "").strip():
            clean_details.append({
                "label": str(raw["label"])[:120],
                "value": str(raw["value"])[:1200],
                "page": raw.get("page") if isinstance(raw.get("page"), int) and raw["page"] > 0 else None,
            })

    clean_course = {
        key: str(course[key]).strip()[:1200] if course.get(key) else None
        for key in ("name", "code", "institution", "term", "instructor", "description")
    }
    return {
        "course": clean_course,
        "assignments": clean_assignments,
        "course_details": clean_details,
        "uncertainties": [str(value)[:500] for value in uncertainties if str(value).strip()][:30],
    }


def extract_pdf_course_details(filename: str, data: bytes) -> dict[str, Any]:
    if not filename.lower().endswith(".pdf"):
        raise AIServiceError(415, "Please upload a PDF file.")
    if not data:
        raise AIServiceError(422, "The uploaded PDF is empty.")
    if len(data) > MAX_PDF_BYTES:
        raise AIServiceError(413, "Please keep PDFs under 20 MB.")
    if b"%PDF-" not in data[:1024]:
        raise AIServiceError(422, "This file does not appear to be a valid PDF.")

    config = get_gemini_config()
    provider = GeminiProvider(config)
    try:
        response = provider._client.models.generate_content(
            model=provider.model,
            contents=[
                types.Content(
                    role="user",
                    parts=[
                        types.Part.from_bytes(data=data, mime_type="application/pdf"),
                        types.Part(text=EXTRACTION_PROMPT),
                    ],
                )
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
                max_output_tokens=max(MAX_OUTPUT_TOKENS, 8192),
            ),
        )
    except errors.APIError as error:
        provider._raise_api_error(error)
    except httpx2.TimeoutException:
        raise AIServiceError(504, "PDF analysis took too long. Try a smaller PDF or try again.") from None
    except httpx2.HTTPError:
        raise AIServiceError(503, "Could not reach the PDF analysis service. Please try again.") from None

    raw = response.text
    if not raw or not raw.strip():
        raise AIServiceError(502, "The PDF analysis service returned no extracted information.")
    try:
        return _normalise(json.loads(raw))
    except (json.JSONDecodeError, TypeError, ValueError):
        raise AIServiceError(502, "The PDF analysis response was malformed. Please try again.") from None
