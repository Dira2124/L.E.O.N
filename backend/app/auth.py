from functools import lru_cache
import os
from typing import Any

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError

ALLOWED_JWT_ALGORITHMS = {"ES256", "RS256", "EdDSA"}
SUPABASE_AUDIENCE = "authenticated"
bearer_scheme = HTTPBearer(auto_error=False)


@lru_cache(maxsize=4)
def _get_jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(
        jwks_url,
        cache_keys=True,
        timeout=5,
    )


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="A valid Supabase access token is required.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_supabase_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()

    project_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    if not project_url:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is not configured on the backend.",
        )

    issuer = f"{project_url}/auth/v1"
    jwks_url = f"{issuer}/.well-known/jwks.json"

    try:
        header = jwt.get_unverified_header(credentials.credentials)
        algorithm = header.get("alg")
        if algorithm not in ALLOWED_JWT_ALGORITHMS:
            raise _unauthorized()

        signing_key = _get_jwks_client(jwks_url).get_signing_key_from_jwt(
            credentials.credentials
        )
        if signing_key.algorithm_name and signing_key.algorithm_name != algorithm:
            raise _unauthorized()

        claims = jwt.decode(
            credentials.credentials,
            signing_key.key,
            algorithms=[algorithm],
            audience=SUPABASE_AUDIENCE,
            issuer=issuer,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
        if not isinstance(claims.get("sub"), str) or not claims["sub"]:
            raise _unauthorized()

        # Keep the verified bearer token available to server-side PostgREST reads.
        # It is never returned to the browser or included in model context.
        claims["_access_token"] = credentials.credentials
        return claims
    except PyJWKClientConnectionError:
        raise HTTPException(
            status_code=503,
            detail="Supabase token verification is temporarily unavailable.",
        ) from None
    except (jwt.InvalidTokenError, PyJWKClientError, ValueError, TypeError):
        raise _unauthorized() from None
