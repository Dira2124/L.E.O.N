from dataclasses import dataclass
from typing import Callable, Literal, Protocol, Sequence

from app.config import AIConfig, get_ai_config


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


class FallbackAIProvider:
    def __init__(self, primary: AIProvider, fallback_factory: Callable[[], AIProvider]):
        self.primary = primary
        self._fallback_factory = fallback_factory
        self._fallback: AIProvider | None = None
        self.model = primary.model

    def generate_reply(
        self,
        message: str,
        history: Sequence[ConversationTurn],
        academic_context: str = "",
    ) -> str:
        try:
            reply = self.primary.generate_reply(message, history, academic_context)
            self.model = self.primary.model
            return reply
        except AIServiceError as error:
            if error.status_code not in {429, 502, 503, 504}:
                raise
            if self._fallback is None:
                self._fallback = self._fallback_factory()
            self.model = self._fallback.model
            return self._fallback.generate_reply(message, history, academic_context)


def _build_provider(name: str, config: AIConfig) -> AIProvider:
    if name == "gemini":
        from app.services.gemini import GeminiProvider

        return GeminiProvider(config.gemini)
    if name == "openai":
        from app.services.openai_provider import OpenAIProvider

        return OpenAIProvider(config.openai_api_key, config.openai_model)
    raise AIServiceError(503, "LEON's response provider is not configured correctly.")


def get_ai_provider() -> AIProvider:
    config = get_ai_config()
    if config.fallback_provider:
        try:
            primary = _build_provider(config.provider, config)
        except AIServiceError:
            return _build_provider(config.fallback_provider, config)
        return FallbackAIProvider(
            primary,
            lambda: _build_provider(config.fallback_provider, config),
        )
    return _build_provider(config.provider, config)
