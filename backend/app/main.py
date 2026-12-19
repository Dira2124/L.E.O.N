from __future__ import annotations

import os
from typing import Literal

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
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

app = FastAPI(
    title="LEON API",
    description="Backend services for Learning Engine for Organization and Navigation.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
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
        return extract_course_outline(file.filename or "outline.txt", data)
    except AIServiceError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from None
    finally:
        await file.close()


@app.get("/api/v1")
def api_root():
    return {
        "name": "LEON",
        "version": "0.1.0",
        "stage": "academic-read-access",
        "ai_connected": True,
        "academic_read_access": True,
    }
