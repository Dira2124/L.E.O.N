import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
MAX_OUTPUT_TOKENS = 512
MAX_MESSAGE_CHARACTERS = 4_000
MAX_HISTORY_MESSAGES = 8
MAX_CONVERSATION_CHARACTERS = 12_000


@dataclass(frozen=True)
class GeminiConfig:
    api_key: str | None
    model: str


def get_gemini_config() -> GeminiConfig:
    api_key = os.getenv("GOOGLE_API_KEY", "").strip() or None
    model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip()
    return GeminiConfig(api_key=api_key, model=model)
