import os
import time
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt.exceptions import PyJWKClientConnectionError

from app.main import app

PROJECT_URL = "https://leon-test.supabase.co"
ISSUER = f"{PROJECT_URL}/auth/v1"


class FakeJWKSClient:
    def __init__(self, public_key):
        self.public_key = public_key

    def get_signing_key_from_jwt(self, _token):
        return SimpleNamespace(key=self.public_key, algorithm_name="RS256")


class SupabaseAuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.other_private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def setUp(self):
        self.client = TestClient(app)
        self.jwks = FakeJWKSClient(self.private_key.public_key())

    def _token(self, **claim_overrides):
        now = int(time.time())
        claims = {
            "sub": "auth-user-123",
            "aud": "authenticated",
            "iss": ISSUER,
            "iat": now,
            "exp": now + 300,
        }
        claims.update(claim_overrides)
        return jwt.encode(
            claims,
            self.private_key,
            algorithm="RS256",
            headers={"kid": "leon-test-key"},
        )

    def _post_chat(self, token=None, body=None, jwks=None):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        with patch.dict(os.environ, {"SUPABASE_URL": PROJECT_URL}), patch(
            "app.auth._get_jwks_client",
            return_value=jwks or self.jwks,
        ):
            return self.client.post(
                "/api/ai/chat",
                json=body or {"message": "Help me focus."},
                headers=headers,
            )

    def test_chat_rejects_missing_bearer_token(self):
        response = self.client.post("/api/ai/chat", json={"message": "Hello"})

        self.assertEqual(response.status_code, 401)

    def test_chat_rejects_malformed_token(self):
        response = self._post_chat(token="not-a-jwt")

        self.assertEqual(response.status_code, 401)

    def test_chat_rejects_expired_token(self):
        response = self._post_chat(token=self._token(exp=int(time.time()) - 1))

        self.assertEqual(response.status_code, 401)

    def test_chat_rejects_invalid_signature(self):
        token = jwt.encode(
            {
                "sub": "auth-user-123",
                "aud": "authenticated",
                "iss": ISSUER,
                "exp": int(time.time()) + 300,
            },
            self.other_private_key,
            algorithm="RS256",
            headers={"kid": "leon-test-key"},
        )

        response = self._post_chat(token=token)

        self.assertEqual(response.status_code, 401)

    def test_chat_rejects_wrong_issuer_and_audience(self):
        wrong_issuer = self._post_chat(token=self._token(iss="https://other.example/auth/v1"))
        wrong_audience = self._post_chat(token=self._token(aud="other"))

        self.assertEqual(wrong_issuer.status_code, 401)
        self.assertEqual(wrong_audience.status_code, 401)

    def test_valid_supabase_token_allows_chat(self):
        from unittest.mock import patch as mock_patch

        class FakeProvider:
            model = "gemini-test"

            def generate_reply(self, message, history, academic_context=""):
                return f"Received: {message}"

        token = self._token()
        with mock_patch("app.main.get_academic_context", return_value="No academic records found"), mock_patch("app.main.get_ai_provider", return_value=FakeProvider()):
            response = self._post_chat(
                token=token,
                body={"message": "Plan my afternoon", "user_id": "untrusted"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"reply": "Received: Plan my afternoon", "model": "gemini-test"})

    def test_missing_supabase_project_url_is_configuration_error(self):
        with patch.dict(os.environ, {"SUPABASE_URL": ""}):
            response = self.client.post(
                "/api/ai/chat",
                json={"message": "Hello"},
                headers={"Authorization": f"Bearer {self._token()}"},
            )

        self.assertEqual(response.status_code, 503)
        self.assertNotIn("service_role", response.text.lower())

    def test_jwks_connection_failure_is_service_unavailable(self):
        unavailable_jwks = SimpleNamespace(
            get_signing_key_from_jwt=Mock(
                side_effect=PyJWKClientConnectionError("JWKS unavailable")
            )
        )
        response = self._post_chat(token=self._token(), jwks=unavailable_jwks)

        self.assertEqual(response.status_code, 503)
        self.assertNotIn("JWKS unavailable", response.text)


if __name__ == "__main__":
    unittest.main()
