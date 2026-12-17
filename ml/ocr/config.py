"""Settings read from environment variables, with defaults."""

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    return int(raw) if raw else default


@dataclass(frozen=True)
class Settings:
    lang: str = os.getenv("OCR_LANG", "eng")
    psm: int = _int("OCR_PSM", 3)
    min_confidence: int = _int("OCR_MIN_CONFIDENCE", 40)
    max_upload_mb: int = _int("OCR_MAX_UPLOAD_MB", 10)
    port: int = _int("OCR_PORT", 8001)


settings = Settings()
