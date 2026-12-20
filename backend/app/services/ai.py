from typing import Protocol, Sequence

from app.config import get_gemini_config
from app.services.gemini import GeminiProvider


class ConversationTurn:
    def __init__(self, role: str, content: str):
        self.role = role
        self.content = content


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
    return GeminiProvider(get_gemini_config())
