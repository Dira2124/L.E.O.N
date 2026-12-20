import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_OPENAI_MODEL = "gpt-4.1-mini"
MAX_OUTPUT_TOKENS = 512
MAX_MESSAGE_CHARACTERS = 4_000
MAX_HISTORY_MESSAGES = 8
MAX_CONVERSATION_CHARACTERS = 12_000


@dataclass(frozen=True)
class GeminiConfig:
    api_key: str | None
    model: str


@dataclass(frozen=True)
class AIConfig:
    provider: str
    fallback_provider: str | None
    gemini: GeminiConfig
    openai_api_key: str | None
    openai_model: str


def get_gemini_config() -> GeminiConfig:
    api_key = os.getenv("GOOGLE_API_KEY", "").strip() or None
    model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip()
    return GeminiConfig(api_key=api_key, model=model)


def get_ai_config() -> AIConfig:
    provider = os.getenv("AI_PROVIDER", "gemini").strip().lower() or "gemini"
    fallback = os.getenv("AI_FALLBACK_PROVIDER", "").strip().lower() or None
    if provider not in {"gemini", "openai"}:
        raise ValueError("AI_PROVIDER must be either 'gemini' or 'openai'.")
    if fallback not in {None, "gemini", "openai"}:
        raise ValueError("AI_FALLBACK_PROVIDER must be either 'gemini' or 'openai'.")
    if fallback == provider:
        fallback = None

    return AIConfig(
        provider=provider,
        fallback_provider=fallback,
        gemini=get_gemini_config(),
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip() or None,
        openai_model=os.getenv("OPENAI_MODEL", DEFAULT_OPENAI_MODEL).strip(),
    )
