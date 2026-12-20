import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from google.genai import errors

from app.auth import get_current_supabase_user
from app.config import GeminiConfig
from app.main import app
from app.services.ai import AIServiceError, ConversationTurn
from app.services.gemini import GeminiProvider, _client_for_key


class FakeAIProvider:
    model = "gemini-3.5-flash-lite"

    def generate_reply(self, message, history, academic_context=""):
        self.message = message
        self.history = history
        self.academic_context = academic_context
        return "Let's make a plan."


class AIEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        app.dependency_overrides[get_current_supabase_user] = lambda: {"sub": "test-user", "_access_token": "test-user-token"}

    def tearDown(self):
        app.dependency_overrides.pop(get_current_supabase_user, None)

    def test_existing_health_endpoint_remains_available(self):
        response = self.client.get("/api/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_gemini_health_reports_configuration_without_key(self):
        with patch.dict(os.environ, {"GOOGLE_API_KEY": "", "GEMINI_MODEL": "gemini-3.5-flash-lite"}):
            response = self.client.get("/api/health/gemini")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["configured"], False)
        self.assertNotIn("api_key", response.json())

    def test_chat_reports_missing_key_as_service_unavailable(self):
        with patch.dict(os.environ, {"GOOGLE_API_KEY": ""}), patch("app.main.get_academic_context", return_value="No academic records"):
            response = self.client.post("/api/ai/chat", json={"message": "Help me focus"})

        self.assertEqual(response.status_code, 503)
        self.assertIn("LEON is temporarily unavailable", response.json()["detail"])

    def test_chat_passes_valid_history_and_returns_structured_reply(self):
        provider = FakeAIProvider()
        history = [
            {"role": "user", "content": "I have two assignments."},
            {"role": "assistant", "content": "What are their due dates?"},
        ]
        with patch("app.main.get_academic_context", return_value="TASKS: Lab report due Friday"), patch("app.main.get_ai_provider", return_value=provider):
            response = self.client.post(
                "/api/ai/chat",
                json={"message": "One is due Friday.", "history": history},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"reply": "Let's make a plan.", "model": "gemini-3.5-flash-lite"},
        )
        self.assertEqual(provider.message, "One is due Friday.")
        self.assertEqual([turn.role for turn in provider.history], ["user", "assistant"])
        self.assertEqual(provider.academic_context, "TASKS: Lab report due Friday")

    def test_chat_rejects_blank_or_oversized_message(self):
        blank_response = self.client.post("/api/ai/chat", json={"message": "  "})
        oversized_response = self.client.post(
            "/api/ai/chat",
            json={"message": "x" * 4_001},
        )

        self.assertEqual(blank_response.status_code, 422)
        self.assertEqual(oversized_response.status_code, 422)

    def test_quota_errors_are_reported_without_retrying(self):
        provider = GeminiProvider.__new__(GeminiProvider)
        provider.model = "gemini-3.5-flash-lite"
        error = errors.APIError(
            429,
            {"error": {"status": "RESOURCE_EXHAUSTED", "message": "quota"}},
        )

        with self.assertRaises(AIServiceError) as raised:
            provider._raise_api_error(error)

        self.assertEqual(raised.exception.status_code, 429)
        self.assertEqual(
            raised.exception.detail,
            "LEON is handling too many requests right now. Please wait a moment and try again.",
        )

    def test_sdk_client_disables_automatic_retries(self):
        _client_for_key.cache_clear()
        with patch("app.services.gemini.genai.Client") as client_constructor:
            GeminiProvider(GeminiConfig(api_key="placeholder", model="configured-model"))

        retry_options = client_constructor.call_args.kwargs["http_options"].retry_options
        self.assertEqual(retry_options.attempts, 1)
        self.assertEqual(retry_options.http_status_codes, [])
        _client_for_key.cache_clear()

    def test_unavailable_model_error_does_not_select_an_alternative(self):
        provider = GeminiProvider.__new__(GeminiProvider)
        provider.model = "configured-model"
        error = errors.APIError(
            404,
            {"error": {"status": "NOT_FOUND", "message": "model unavailable"}},
        )

        with self.assertRaises(AIServiceError) as raised:
            provider._raise_api_error(error)

        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("temporarily unavailable", raised.exception.detail)
        self.assertNotIn("no alternative model", raised.exception.detail)

    def test_provider_requires_a_configured_key(self):
        with self.assertRaises(AIServiceError) as raised:
            GeminiProvider(GeminiConfig(api_key=None, model="gemini-3.5-flash-lite"))

        self.assertEqual(raised.exception.status_code, 503)




if __name__ == "__main__":
    unittest.main()
