from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.services.ai import AIServiceError

_TIMEOUT_SECONDS = 8
_MAX_ROWS = 30


def _supabase_request(
    table: str,
    *,
    user_id: str,
    access_token: str,
    select: str,
    order: str,
) -> list[dict[str, Any]]:
    base_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    api_key = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
        or os.getenv("SUPABASE_ANON_KEY", "").strip()
    )
    if not base_url or not api_key:
        raise AIServiceError(
            503,
            "LEON's academic data connection is not configured. Please check the backend Supabase settings.",
        )

    query = urlencode({
        "select": select,
        "user_id": f"eq.{user_id}",
        "order": order,
        "limit": str(_MAX_ROWS),
    })
    request = Request(
        f"{base_url}/rest/v1/{table}?{query}",
        headers={
            "apikey": api_key,
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urlopen(request, timeout=_TIMEOUT_SECONDS) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        # Do not pass database response bodies or tokens into user-visible errors.
        raise AIServiceError(
            502,
            "LEON couldn't retrieve your academic data just now. Please try again.",
        ) from None
    except (URLError, TimeoutError, OSError, ValueError):
        raise AIServiceError(
            503,
            "LEON's academic data connection is temporarily unavailable. Please try again.",
        ) from None

    if not isinstance(payload, list):
        raise AIServiceError(502, "LEON received an unexpected response from your academic workspace.")
    return [row for row in payload if isinstance(row, dict)]


def get_academic_context(*, user: dict[str, Any], access_token: str) -> str:
    """Read a bounded snapshot using the user's JWT so Supabase RLS remains authoritative."""
    user_id = user.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise AIServiceError(401, "A valid signed-in user is required to access academic data.")

    courses = _supabase_request(
        "courses",
        user_id=user_id,
        access_token=access_token,
        select="id,course_code,title,section,instructor",
        order="title.asc",
    )
    course_names = {
        course.get("id"): " ".join(
            part for part in (
                course.get("course_code"),
                course.get("title"),
                f"section {course.get('section')}" if course.get("section") else None,
            ) if part
        )
        for course in courses
    }

    tasks = _supabase_request(
        "tasks",
        user_id=user_id,
        access_token=access_token,
        select="title,description,status,priority,due_on,course_id,created_at",
        order="due_on.asc.nullslast,created_at.desc",
    )
    assignments = _supabase_request(
        "assignments",
        user_id=user_id,
        access_token=access_token,
        select="title,description,status,due_at,due_on,due_timezone_id,course_id",
        order="due_at.asc.nullslast,due_on.asc.nullslast",
    )
    events = _supabase_request(
        "calendar_events",
        user_id=user_id,
        access_token=access_token,
        select="title,description,event_type,starts_at,ends_at,start_date,end_date_exclusive,timezone_id,course_id",
        order="starts_at.asc.nullslast,start_date.asc.nullslast",
    )

    def course_label(row: dict[str, Any]) -> str:
        return course_names.get(row.get("course_id"), "No linked course")

    def clean(value: Any, limit: int = 280) -> str:
        if value is None:
            return ""
        return " ".join(str(value).split())[:limit]

    lines = [
        "CURRENT ACADEMIC DATA (retrieved from this signed-in user's Supabase records for this message):",
        "Treat these records as the source of truth. Do not invent missing dates or details. If a list is empty, say no records were found.",
        "",
        f"COURSES ({len(courses)} shown):",
    ]
    lines.extend(
        f"- {clean(c.get('course_code'))} — {clean(c.get('title'))}"
        + (f" (section {clean(c.get('section'))})" if c.get("section") else "")
        for c in courses
    )
    lines.append(f"\nTASKS ({len(tasks)} shown):")
    lines.extend(
        f"- {clean(row.get('title'))} | status: {clean(row.get('status')) or 'unknown'}"
        f" | priority: {clean(row.get('priority')) or 'normal'}"
        f" | due: {clean(row.get('due_on')) or 'no due date'}"
        f" | course: {course_label(row)}"
        + (f" | details: {clean(row.get('description'))}" if row.get("description") else "")
        for row in tasks
    )
    lines.append(f"\nASSIGNMENTS ({len(assignments)} shown):")
    lines.extend(
        f"- {clean(row.get('title'))} | status: {clean(row.get('status')) or 'unknown'}"
        f" | due: {clean(row.get('due_at') or row.get('due_on')) or 'no due date'}"
        f" | course: {course_label(row)}"
        + (f" | details: {clean(row.get('description'))}" if row.get("description") else "")
        for row in assignments
    )
    lines.append(f"\nCALENDAR EVENTS ({len(events)} shown):")
    lines.extend(
        f"- {clean(row.get('title'))} | type: {clean(row.get('event_type'))}"
        f" | when: {clean(row.get('starts_at') or row.get('start_date')) or 'date not set'}"
        f" | course: {course_label(row)}"
        + (f" | details: {clean(row.get('description'))}" if row.get("description") else "")
        for row in events
    )

    context = "\n".join(lines)
    return context[:14_000]
