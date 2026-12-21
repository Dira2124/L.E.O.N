from __future__ import annotations

import os
from typing import Literal

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import RedirectResponse
import httpx
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator, model_validator

from app.config import (
    MAX_CONVERSATION_CHARACTERS,
    MAX_HISTORY_MESSAGES,
    MAX_MESSAGE_CHARACTERS,
    get_gemini_config,
)
from app.auth import get_current_supabase_user
from app.services.academic_context import get_academic_context
from app.services.ai import AIServiceError, ConversationTurn, get_ai_provider
from app.services.course_outline import extract_course_outline
from app.services.learning_plan import extract_learning_plan
from app.services import google_calendar

app = FastAPI(
    title="LEON API",
    description="Backend services for Learning Engine for Organization and Navigation.",
    version="0.1.0",
)

frontend_origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://leon-frontend-tau.vercel.app",
}
frontend_origins.update(
    origin.strip().rstrip("/")
    for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(frontend_origins),
    allow_origin_regex=r"https://[a-z0-9-]+\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "leon-api",
        "message": "LEON backend is running.",
    }


class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARACTERS)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message content must not be blank.")
        return value


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARACTERS)
    history: list[ChatHistoryMessage] = Field(
        default_factory=list,
        max_length=MAX_HISTORY_MESSAGES,
    )

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message must not be blank.")
        return value

    @model_validator(mode="after")
    def conversation_must_fit_limit(self) -> ChatRequest:
        total_characters = len(self.message) + sum(
            len(turn.content) for turn in self.history
        )
        if total_characters > MAX_CONVERSATION_CHARACTERS:
            raise ValueError("Conversation exceeds the maximum allowed size.")
        return self


class ChatResponse(BaseModel):
    reply: str
    model: str

@app.get("/api/health/gemini")
def gemini_health():
    config = get_gemini_config()
    return {
        "provider": "gemini",
        "configured": bool(config.api_key and config.model),
        "model": config.model or None,
    }


@app.get("/api/health/supabase")
def supabase_health():
    url = os.getenv("SUPABASE_URL", "").strip()
    publishable_key = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
        or os.getenv("SUPABASE_ANON_KEY", "").strip()
    )
    return {
        "configured": bool(url and publishable_key),
        "project_matches": url.rstrip("/").endswith(
            "ripidkozbyiwajdxhgpm.supabase.co"
        ),
        "academic_read_access": bool(url and publishable_key),
    }


@app.post("/api/ai/chat", response_model=ChatResponse)
def ai_chat(
    request: ChatRequest,
    user: dict = Depends(get_current_supabase_user),
):
    try:
        access_token = user.get("_access_token")
        if not isinstance(access_token, str) or not access_token:
            raise AIServiceError(401, "A valid signed-in session is required to read academic data.")

        academic_context = get_academic_context(
            user=user,
            access_token=access_token,
        )
        provider = get_ai_provider()
        history = [
            ConversationTurn(role=turn.role, content=turn.content)
            for turn in request.history
        ]
        reply = provider.generate_reply(
            request.message,
            history,
            academic_context=academic_context,
        )
    except AIServiceError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail=error.detail,
        ) from None

    return ChatResponse(reply=reply, model=provider.model)


@app.post("/api/courses/extract-outline")
async def extract_outline(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_supabase_user),
):
    # Authentication is required; extraction does not write to the user's records.
    del user
    try:
        data = await file.read(12 * 1024 * 1024 + 1)
        if len(data) > 12 * 1024 * 1024:
            raise AIServiceError(413, "That file is too large. Please keep course outlines under 12 MB.")
        filename = file.filename or "outline.txt"
        try:
            learning_plan = extract_learning_plan(filename, data)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        if learning_plan is not None:
            return learning_plan
        return extract_course_outline(filename, data)
    except AIServiceError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from None
    finally:
        await file.close()


@app.get("/api/integrations/google/connect")
async def google_calendar_connect(user: dict = Depends(get_current_supabase_user)):
    url = await google_calendar.authorization_url(user["sub"])
    return {"authorization_url": url}


@app.get("/api/integrations/google/callback")
async def google_calendar_callback(code: str | None = None, state: str | None = None, error: str | None = None):
    if error:
        return RedirectResponse("http://localhost:5173/?google_calendar=denied")
    if not code or not state:
        raise HTTPException(400, "Google authorization response is incomplete.")
    await google_calendar.finish_authorization(code, state)
    return RedirectResponse("http://localhost:5173/?google_calendar=connected")


@app.get("/api/integrations/google/status")
async def google_calendar_status(user: dict = Depends(get_current_supabase_user)):
    return await google_calendar.connection_status(user["sub"])


@app.post("/api/integrations/google/sync")
async def google_calendar_sync(
    time_min: str,
    time_max: str,
    user: dict = Depends(get_current_supabase_user),
):
    if len(time_min) > 40 or len(time_max) > 40 or time_min >= time_max:
        raise HTTPException(422, "A valid time range is required.")
    imported = await google_calendar.import_events(user["sub"], time_min, time_max)
    return {"imported": imported}


@app.delete("/api/integrations/google/disconnect")
async def google_calendar_disconnect(user: dict = Depends(get_current_supabase_user)):
    await google_calendar.disconnect(user["sub"])
    return {"connected": False}


@app.get("/api/v1")
def api_root():
    return {
        "name": "LEON",
        "version": "0.1.0",
        "stage": "academic-read-access",
        "ai_connected": True,
        "academic_read_access": True,
    }


@app.delete("/api/account")
async def delete_account(user: dict = Depends(get_current_supabase_user)):
    """Permanently delete the authenticated user's Supabase Auth account."""
    project_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not project_url or not service_role_key:
        raise HTTPException(
            status_code=503,
            detail="Account deletion is not configured. Please contact LEON support.",
        )

    user_id = user.get("sub")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.delete(
                f"{project_url}/auth/v1/admin/users/{user_id}",
                headers={
                    "apikey": service_role_key,
                    "Authorization": f"Bearer {service_role_key}",
                },
            )
        if response.status_code not in (200, 204):
            raise HTTPException(
                status_code=502,
                detail="Supabase could not delete this account. Please try again later.",
            )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=503,
            detail="Account deletion is temporarily unavailable. Please try again later.",
        ) from None

    return {"deleted": True}
