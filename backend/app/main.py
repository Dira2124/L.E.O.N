from __future__ import annotations

import os
from typing import Literal

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator, model_validator

from app.config import (
    MAX_CONVERSATION_CHARACTERS,
    MAX_HISTORY_MESSAGES,
    MAX_MESSAGE_CHARACTERS,
    get_gemini_config,
)
from app.auth import get_current_supabase_user
from app.services.ai import AIServiceError, ConversationTurn, get_ai_provider
from app.services.pdf_course_extractor import extract_pdf_course_details

app = FastAPI(
    title="LEON API",
    description="Backend services for Learning Engine for Organization and Navigation.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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
    return {
        "configured": bool(url),
        "project_matches": url.rstrip("/").endswith(
            "ripidkozbyiwajdxhgpm.supabase.co"
        ),
    }

@app.post("/api/ai/chat", response_model=ChatResponse)
def ai_chat(
    request: ChatRequest,
    _user: dict = Depends(get_current_supabase_user),
):
    try:
        provider = get_ai_provider()
        history = [
            ConversationTurn(role=turn.role, content=turn.content)
            for turn in request.history
        ]
        reply = provider.generate_reply(request.message, history)
    except AIServiceError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail=error.detail,
        ) from None

    return ChatResponse(reply=reply, model=provider.model)


@app.post("/api/courses/extract-pdf")
async def extract_pdf_course(
    file: UploadFile = File(...),
    _user: dict = Depends(get_current_supabase_user),
):
    try:
        data = await file.read(20 * 1024 * 1024 + 1)
        return await run_in_threadpool(extract_pdf_course_details, file.filename or "course.pdf", data)
    except AIServiceError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail) from None
    finally:
        await file.close()


@app.get("/api/v1")
def api_root():
    return {
        "name": "LEON",
        "version": "0.1.0",
        "stage": "foundation",
        "ai_connected": False,
    }
