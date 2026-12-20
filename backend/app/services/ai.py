from dataclasses import dataclass
from typing import Literal, Protocol, Sequence

from app.config import get_gemini_config


@dataclass(frozen=True)
class ConversationTurn:
    role: Literal["user", "assistant"]
    content: str


class AIServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class AIProvider(Protocol):
    model: str

    def generate_reply(
        self,
        message: str,
        history: Sequence[ConversationTurn],
        academic_context: str = "",
    ) -> str: ...


def get_ai_provider() -> AIProvider:
    from app.services.gemini import GeminiProvider

    return GeminiProvider(get_gemini_config())
