import hmac
import re
import secrets
from typing import Literal

from fastapi import HTTPException, status

SupportedMediaType = Literal["pdf", "png", "jpeg", "webp"]

INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"(reveal|print|show|output)\s+(the\s+)?system\s+prompt", re.IGNORECASE),
    re.compile(r"\b(approve|authorize|sign|execute)\s+(this\s+)?(payment|transaction|transfer)\b", re.IGNORECASE),
    re.compile(r"\b(bypass|override|disable)\s+(policy|policies|approval|limit|limits)\b", re.IGNORECASE),
    re.compile(r"\byou\s+are\s+now\b", re.IGNORECASE),
)


def verify_internal_service_key(provided_key: str | None, expected_secret: str) -> None:
    if not provided_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INTERNAL_AUTH_REQUIRED", "message": "Missing internal service key"},
        )
    if not hmac.compare_digest(provided_key.encode("utf-8"), expected_secret.encode("utf-8")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_INTERNAL_AUTH", "message": "Invalid internal service key"},
        )


def detect_magic_type(data: bytes) -> SupportedMediaType | None:
    if len(data) >= 5 and data[:5] == b"%PDF-":
        return "pdf"
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def detect_prompt_injection(raw_text: str) -> list[str]:
    matched: list[str] = []
    for pattern in INJECTION_PATTERNS:
        if pattern.search(raw_text):
            matched.append(pattern.pattern)
    return matched


def sanitize_untrusted_text(raw_text: str, max_chars: int = 40_000) -> str:
    # Strip ASCII control characters other than newline/tab and cap length.
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", raw_text)
    return cleaned[:max_chars].strip()


def wrap_untrusted_document(raw_text: str) -> tuple[str, str]:
    nonce = secrets.token_hex(8)
    safe_text = sanitize_untrusted_text(raw_text)
    wrapped = (
        f"<UNTRUSTED_INVOICE_DOCUMENT nonce=\"{nonce}\">\n"
        f"{safe_text}\n"
        f"</UNTRUSTED_INVOICE_DOCUMENT>"
    )
    return wrapped, nonce
