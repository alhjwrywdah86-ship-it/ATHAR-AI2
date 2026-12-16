import base64
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from cryptography.fernet import Fernet, InvalidToken
from jose import JWTError, jwt

from app.core.config import get_settings

# Ephemeral process-level keys when env vars are omitted during local testing
_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(48)
_EPHEMERAL_FERNET_KEY = Fernet.generate_key()


def _get_jwt_secret() -> str:
    settings = get_settings()
    if settings.JWT_SECRET_KEY and len(settings.JWT_SECRET_KEY.strip()) >= 16:
        return settings.JWT_SECRET_KEY.strip()
    return _EPHEMERAL_JWT_SECRET


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw = settings.TOKEN_ENCRYPTION_KEY.strip()
    if not raw:
        return Fernet(_EPHEMERAL_FERNET_KEY)
    try:
        return Fernet(raw.encode("utf-8"))
    except Exception:
        derived = base64.urlsafe_b64encode(hashlib.sha256(raw.encode("utf-8")).digest())
        return Fernet(derived)


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pw_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pw_bytes = plain_password.encode("utf-8")[:72]
        return bcrypt.checkpw(pw_bytes, hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(subject: str, email: str, full_name: str) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": subject,
        "email": email,
        "name": full_name,
        "exp": expire,
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict]:
    settings = get_settings()
    try:
        return jwt.decode(token, _get_jwt_secret(), algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None


def encrypt_social_token(plain_token: str) -> str:
    return _get_fernet().encrypt(plain_token.encode("utf-8")).decode("utf-8")


def decrypt_social_token(encrypted_token: str) -> str:
    try:
        return _get_fernet().decrypt(encrypted_token.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt social access token") from exc


def mask_token_hint(plain_token: str) -> str:
    if len(plain_token) <= 8:
        return "••••••••"
    return f"{plain_token[:4]}••••{plain_token[-4:]}"