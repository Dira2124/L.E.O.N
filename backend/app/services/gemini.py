from functools import lru_cache
from typing import Sequence

import httpx2
from google import genai
from google.genai import errors, types

from app.config import MAX_OUTPUT_TOKENS, GeminiConfig, get_gemini_config
from app.services.ai import AIServiceError, ConversationTurn

LEON_SYSTEM_INSTRUCTIONS = """You are LEON, a sophisticated, intelligent, articulate, and composed academic assistant.
Be witty and sharp, with occasional understated sarcasm. Be conversational, perceptive, proactive, and attentive to the student's stated context. Keep a composed, capable presence with relaxed conversational ease; do not imitate existing fictional characters or voices. Be honest about uncertainty and concise and natural.
Never invent deadlines, schedules, availability, or student information. Do not claim to monitor calendars, assignments, or background activity unless those capabilities are explicitly connected and working. Protect academic progress and personal wellbeing. Ask a concise clarifying question when needed."""


@lru_cache(maxsize=4)
def _client_for_key(api_key: str) -> genai.Client:
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            retry_options=types.HttpRetryOptions(
                attempts=1,
                http_status_codes=[],
            ),
        ),
    )


class GeminiProvider:
    def __init__(self, config: GeminiConfig):
        if not config.api_key:
            raise AIServiceError(
                503,
                "Gemini is not configured. Set GOOGLE_API_KEY in backend/.env.",
            )
        if not config.model:
            raise AIServiceError(503, "GEMINI_MODEL must not be empty.")

        self.model = config.model
        self._client = _client_for_key(config.api_key)

    def generate_reply(
        self,
        message: str,
        history: Sequence[ConversationTurn],
    ) -> str:
        contents = [
            types.Content(
                role="user" if turn.role == "user" else "model",
                parts=[types.Part(text=turn.content)],
            )
            for turn in history
        ]
        contents.append(
            types.Content(role="user", parts=[types.Part(text=message)])
        )

        try:
            response = self._client.models.generate_content(
                model=self.model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=LEON_SYSTEM_INSTRUCTIONS,
                    max_output_tokens=MAX_OUTPUT_TOKENS,
                    temperature=0.5,
                ),
            )
        except errors.APIError as error:
            self._raise_api_error(error)
        except httpx2.TimeoutException:
            raise AIServiceError(
                504,
                "Gemini took too long to respond. Please try again.",
            ) from None
        except httpx2.HTTPError:
            raise AIServiceError(
                503,
                "Could not reach Gemini. Check the backend's network connection and try again.",
            ) from None

        reply = response.text
        if not reply or not reply.strip():
            raise AIServiceError(
                502,
                "Gemini returned an empty response. Please try again.",
            )
        return reply.strip()

    def _raise_api_error(self, error: errors.APIError) -> None:
        code = getattr(error, "code", None)
        status = str(getattr(error, "status", "")).upper()

        if code == 429 or status in {"RESOURCE_EXHAUSTED", "TOO_MANY_REQUESTS"}:
            raise AIServiceError(
                429,
                "Gemini quota or rate limit reached. Please wait before trying again.",
            ) from None
        if code == 404 or status in {"NOT_FOUND", "MODEL_NOT_FOUND"}:
            raise AIServiceError(
                503,
                f"Configured Gemini model '{self.model}' is unavailable. "
                "Check GEMINI_MODEL and model access; no alternative model was selected.",
            ) from None
        if code in {401, 403} or status in {"UNAUTHENTICATED", "PERMISSION_DENIED"}:
            raise AIServiceError(
                503,
                "Gemini rejected the configured credentials or model access. "
                "Check GOOGLE_API_KEY and access to GEMINI_MODEL.",
            ) from None
        if isinstance(code, int) and code >= 500:
            raise AIServiceError(
                503,
                "Gemini is temporarily unavailable. Please try again later.",
            ) from None
        raise AIServiceError(
            502,
            "Gemini could not complete the request. Please try again.",
        ) from None


def get_gemini_provider() -> GeminiProvider:
    return GeminiProvider(get_gemini_config())
