
import os
from functools import lru_cache

from dotenv import load_dotenv
import httpx
import jwt

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from jwt.exceptions import InvalidTokenError
from pydantic import BaseModel, EmailStr


# Load environment variables
load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")

JWKS_URL = f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json"
USER_URL = f"{SUPABASE_URL}/auth/v1/user"
TOKEN_URL = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"

security = HTTPBearer(auto_error=False)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


def check_configuration():
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(
            status_code=500,
            detail="Supabase authentication is not configured",
        )


def unauthorized():
    raise HTTPException(
        status_code=401,
        detail="Invalid or expired authentication token",
        headers={"WWW-Authenticate": "Bearer"},
    )


@lru_cache(maxsize=1)
def get_jwks_client():
    return PyJWKClient(JWKS_URL)


def verify_access_token(token: str) -> dict:
    check_configuration()

    try:
        header = jwt.get_unverified_header(token)
        algorithm = header.get("alg")

        if algorithm == "ES256":
            signing_key = get_jwks_client().get_signing_key_from_jwt(token)

            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256"],
                audience="authenticated",
                issuer=f"{SUPABASE_URL}/auth/v1",
            )

            if not claims.get("sub"):
                unauthorized()

            if claims.get("role") != "authenticated":
                unauthorized()

            return claims

        elif algorithm == "HS256":
            # Verify legacy tokens through Supabase Auth.
            response = httpx.get(
                USER_URL,
                headers={
                    "apikey": SUPABASE_ANON_KEY,
                    "Authorization": f"Bearer {token}",
                },
                timeout=10.0,
            )

            if response.status_code != 200:
                unauthorized()

            user = response.json()

            return {
                "sub": user["id"],
                "email": user.get("email"),
                "role": "authenticated",
            }

        else:
            unauthorized()

    except HTTPException:
        raise
    except InvalidTokenError:
        unauthorized()
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Authentication service temporarily unavailable",
        )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    if credentials is None:
        unauthorized()

    return verify_access_token(credentials.credentials)


def login_user(email: str, password: str) -> dict:
    check_configuration()

    try:
        response = httpx.post(
            TOKEN_URL,
            headers={
                "apikey": SUPABASE_ANON_KEY,
                "Content-Type": "application/json",
            },
            json={
                "email": email,
                "password": password,
            },
            timeout=15.0,
        )

        if response.status_code != 200:
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password",
            )

        return response.json()

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication service unavailable",
        )
