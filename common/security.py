"""Passwords, JWTs and role checks."""
import datetime as dt
import uuid
from dataclasses import dataclass

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import get_settings

_hasher = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)
ROLES = ("owner", "staff", "customer", "admin")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


# Used to spend the same time on unknown users as on wrong passwords.
DUMMY_HASH = hash_password("not-a-real-password")


@dataclass(frozen=True)
class Principal:
    user_id: uuid.UUID
    tenant_id: uuid.UUID | None  # None only for platform admins
    role: str


def create_token(user_id: uuid.UUID, tenant_id: uuid.UUID | None, role: str) -> str:
    s = get_settings()
    now = dt.datetime.now(dt.timezone.utc)
    claims = {"sub": str(user_id), "tid": str(tenant_id) if tenant_id else None, "role": role,
              "iss": s.jwt_issuer, "iat": now, "exp": now + dt.timedelta(minutes=s.jwt_ttl_minutes)}
    return jwt.encode(claims, s.jwt_secret, algorithm="HS256")


def decode_token(token: str) -> Principal:
    s = get_settings()
    try:
        c = jwt.decode(token, s.jwt_secret, algorithms=["HS256"], issuer=s.jwt_issuer,
                       options={"require": ["exp", "sub", "role", "iss"]})
        role = c["role"]
        if role not in ROLES:
            raise ValueError("bad role")
        tid = uuid.UUID(c["tid"]) if c.get("tid") else None
        return Principal(uuid.UUID(c["sub"]), tid, role)
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})


def current_principal(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> Principal:
    if creds is None:
        raise HTTPException(401, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    return decode_token(creds.credentials)


def require_roles(*roles: str):
    def dep(principal: Principal = Depends(current_principal)) -> Principal:
        if principal.role not in roles:
            raise HTTPException(403, "Not allowed for your role")
        return principal
    return dep
