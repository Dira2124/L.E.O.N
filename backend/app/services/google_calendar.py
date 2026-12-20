from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
SCOPES = "https://www.googleapis.com/auth/calendar.events"


def _required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise HTTPException(503, f"Google Calendar integration is not configured ({name}).")
    return value


def _redirect_uri() -> str:
    return _required("GOOGLE_REDIRECT_URI")


def _state_secret() -> str:
    return _required("GOOGLE_OAUTH_STATE_SECRET")


def _fernet() -> Fernet:
    try:
        return Fernet(_required("GOOGLE_TOKEN_ENCRYPTION_KEY").encode())
    except Exception:
        raise HTTPException(503, "GOOGLE_TOKEN_ENCRYPTION_KEY must be a valid Fernet key.") from None


def _encode_state(user_id: str) -> str:
    payload = json.dumps({"sub": user_id, "exp": int(time.time()) + 600}, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(payload).rstrip(b"=")
    signature = hmac.new(_state_secret().encode(), body, hashlib.sha256).digest()
    return (body + b"." + base64.urlsafe_b64encode(signature).rstrip(b"=")).decode()


def _decode_state(state: str) -> str:
    try:
        body, supplied = state.encode().split(b".", 1)
        expected = hmac.new(_state_secret().encode(), body, hashlib.sha256).digest()
        signature = base64.urlsafe_b64decode(supplied + b"=" * (-len(supplied) % 4))
        if not hmac.compare_digest(signature, expected):
            raise ValueError
        payload = json.loads(base64.urlsafe_b64decode(body + b"=" * (-len(body) % 4)))
        if int(payload["exp"]) < int(time.time()) or not isinstance(payload["sub"], str):
            raise ValueError
        return payload["sub"]
    except Exception:
        raise HTTPException(400, "Google authorization state is invalid or expired.") from None


def _db_headers() -> dict[str, str]:
    key = _required("SUPABASE_SERVICE_ROLE_KEY")
    return {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def _db_url() -> str:
    return _required("SUPABASE_URL").rstrip("/") + "/rest/v1/google_calendar_connections"


async def _save_connection(user_id: str, token: dict[str, Any]) -> None:
    fernet = _fernet()
    encrypted = fernet.encrypt(json.dumps(token).encode()).decode()
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(
            _db_url(),
            params={"on_conflict": "user_id"},
            headers={**_db_headers(), "Prefer": "resolution=merge-duplicates,return=minimal"},
            json={"user_id": user_id, "encrypted_token": encrypted, "updated_at": datetime.now(timezone.utc).isoformat()},
        )
    if response.is_error:
        raise HTTPException(502, "Could not securely save the Google Calendar connection.")


async def _load_connection(user_id: str) -> dict[str, Any] | None:
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(_db_url(), params={"user_id": f"eq.{user_id}", "select": "encrypted_token", "limit": "1"}, headers=_db_headers())
    if response.is_error:
        raise HTTPException(502, "Could not read the Google Calendar connection.")
    rows = response.json()
    if not rows:
        return None
    try:
        return json.loads(_fernet().decrypt(rows[0]["encrypted_token"].encode()))
    except (InvalidToken, ValueError, KeyError, TypeError):
        raise HTTPException(500, "Stored Google Calendar credentials could not be decrypted.") from None


async def _delete_connection(user_id: str) -> None:
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.delete(_db_url(), params={"user_id": f"eq.{user_id}"}, headers=_db_headers())
    if response.is_error:
        raise HTTPException(502, "Could not disconnect Google Calendar.")


async def authorization_url(user_id: str) -> str:
    params = {
        "client_id": _required("GOOGLE_CLIENT_ID"),
        "redirect_uri": _redirect_uri(),
        "response_type": "code",
        "scope": SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": _encode_state(user_id),
    }
    return GOOGLE_AUTH_URL + "?" + urlencode(params)


async def finish_authorization(code: str, state: str) -> str:
    user_id = _decode_state(state)
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(GOOGLE_TOKEN_URL, data={
            "code": code,
            "client_id": _required("GOOGLE_CLIENT_ID"),
            "client_secret": _required("GOOGLE_CLIENT_SECRET"),
            "redirect_uri": _redirect_uri(),
            "grant_type": "authorization_code",
        })
    if response.is_error:
        raise HTTPException(502, "Google could not complete the authorization. Please reconnect and try again.")
    token = response.json()
    if not token.get("refresh_token"):
        previous = await _load_connection(user_id)
        if previous and previous.get("refresh_token"):
            token["refresh_token"] = previous["refresh_token"]
    if not token.get("refresh_token"):
        raise HTTPException(502, "Google did not return a refresh token. Remove LEON from your Google account permissions and reconnect.")
    await _save_connection(user_id, token)
    return user_id


async def _fresh_access_token(user_id: str) -> tuple[str, dict[str, Any]]:
    token = await _load_connection(user_id)
    if not token:
        raise HTTPException(404, "Google Calendar is not connected.")
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(GOOGLE_TOKEN_URL, data={
            "client_id": _required("GOOGLE_CLIENT_ID"),
            "client_secret": _required("GOOGLE_CLIENT_SECRET"),
            "refresh_token": token["refresh_token"],
            "grant_type": "refresh_token",
        })
    if response.is_error:
        raise HTTPException(502, "Google authorization expired. Please reconnect Google Calendar.")
    refreshed = response.json()
    token.update(refreshed)
    token.setdefault("refresh_token", token.get("refresh_token"))
    await _save_connection(user_id, token)
    return token["access_token"], token


async def connection_status(user_id: str) -> dict[str, bool]:
    token = await _load_connection(user_id)
    if not token:
        return {"connected": False, "can_write": False}
    granted = str(token.get("scope", ""))
    return {"connected": True, "can_write": "https://www.googleapis.com/auth/calendar.events" in granted}


async def disconnect(user_id: str) -> None:
    token = await _load_connection(user_id)
    if token and token.get("refresh_token"):
        async with httpx.AsyncClient(timeout=15) as client:
            await client.post("https://oauth2.googleapis.com/revoke", params={"token": token["refresh_token"]})
    await _delete_connection(user_id)


async def import_events(user_id: str, time_min: str, time_max: str) -> int:
    access_token, _ = await _fresh_access_token(user_id)
    headers = {"Authorization": f"Bearer {access_token}"}
    events: list[dict[str, Any]] = []
    page_token = None
    async with httpx.AsyncClient(timeout=30) as client:
        while True:
            params: dict[str, Any] = {"timeMin": time_min, "timeMax": time_max, "singleEvents": "true", "orderBy": "startTime", "maxResults": 250}
            if page_token:
                params["pageToken"] = page_token
            response = await client.get(GOOGLE_EVENTS_URL, params=params, headers=headers)
            if response.is_error:
                raise HTTPException(502, "Google Calendar events could not be retrieved.")
            payload = response.json()
            events.extend(payload.get("items", []))
            page_token = payload.get("nextPageToken")
            if not page_token:
                break

    rows = []
    for event in events:
        if event.get("status") == "cancelled" or not event.get("id"):
            continue
        start, end = event.get("start", {}), event.get("end", {})
        row: dict[str, Any] = {
            "user_id": user_id,
            "title": (event.get("summary") or "Google Calendar event")[:500],
            "description": event.get("description"),
            "event_type": "fixed_commitment",
            "source_kind": "external_integration",
            "source_system": "google_calendar",
            "source_identifier": event["id"],
            "created_by_kind": "external_integration",
            "last_modified_by_kind": "external_integration",
            "timezone_id": start.get("timeZone") or end.get("timeZone") or "UTC",
        }
        if start.get("dateTime") and end.get("dateTime"):
            row.update({"starts_at": start["dateTime"], "ends_at": end["dateTime"]})
        elif start.get("date") and end.get("date"):
            row.update({"start_date": start["date"], "end_date_exclusive": end["date"]})
        else:
            continue
        rows.append(row)

    if rows:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                _required("SUPABASE_URL").rstrip("/") + "/rest/v1/calendar_events",
                params={"on_conflict": "user_id,source_system,source_identifier"},
                headers={**_db_headers(), "Prefer": "resolution=merge-duplicates,return=minimal"},
                json=rows,
            )
        if response.is_error:
            raise HTTPException(502, "Google events were retrieved but could not be imported into LEON.")
    return len(rows)

async def create_study_event(user_id: str, title: str, starts_at: str, ends_at: str, plan_key: str, description: str, timezone_id: str) -> dict[str, Any]:
    access_token, token = await _fresh_access_token(user_id)
    granted = str(token.get('scope', ''))
    if 'https://www.googleapis.com/auth/calendar.events' not in granted:
        raise HTTPException(403, 'Reconnect Google Calendar and approve event-management permission before adding study sessions.')
    event_id = hashlib.sha256((user_id + ':' + plan_key).encode()).hexdigest()[:32]
    payload = {'id': event_id, 'summary': title[:500], 'description': (description + '\n\nCreated by LEON.').strip()[:8000], 'start': {'dateTime': starts_at, 'timeZone': timezone_id}, 'end': {'dateTime': ends_at, 'timeZone': timezone_id}}
    headers = {'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'}
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(GOOGLE_EVENTS_URL, headers=headers, json=payload)
        if response.status_code == 409:
            existing = await client.get(GOOGLE_EVENTS_URL + '/' + event_id, headers=headers)
            if existing.is_error:
                raise HTTPException(502, 'Google Calendar already contains this plan, but LEON could not verify it.')
            event = existing.json()
            return {'event_id': event_id, 'already_exists': True, 'html_link': event.get('htmlLink')}
        if response.is_error:
            raise HTTPException(502, 'Google Calendar could not save the approved study session.')
        event = response.json()
    row = {'user_id': user_id, 'title': title[:500], 'description': description, 'event_type': 'flexible_session', 'starts_at': starts_at, 'ends_at': ends_at, 'timezone_id': timezone_id, 'source_kind': 'external_integration', 'source_system': 'google_calendar', 'source_identifier': event_id, 'created_by_kind': 'external_integration', 'last_modified_by_kind': 'external_integration'}
    async with httpx.AsyncClient(timeout=30) as client:
        saved = await client.post(_required('SUPABASE_URL').rstrip('/') + '/rest/v1/calendar_events', params={'on_conflict': 'user_id,source_system,source_identifier'}, headers={**_db_headers(), 'Prefer': 'resolution=merge-duplicates,return=minimal'}, json=row)
    if saved.is_error:
        raise HTTPException(502, 'The event was created in Google Calendar, but LEON could not update its local calendar. Sync Google Calendar to import it.')
    return {'event_id': event_id, 'already_exists': False, 'html_link': event.get('htmlLink')}
