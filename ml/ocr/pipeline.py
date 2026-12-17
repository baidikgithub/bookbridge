"""End-to-end extraction: image bytes -> preprocess -> OCR -> parse."""

from pathlib import Path

from ocr.config import Settings, settings as default_settings
from ocr.engine import run_ocr
from ocr.models import ExtractionResult
from ocr.parser import parse
from ocr.preprocess import load_image, preprocess


def extract_from_bytes(data: bytes, settings: Settings = default_settings) -> ExtractionResult:
    image = preprocess(load_image(data))
    lines = run_ocr(image, settings.lang, settings.psm, settings.min_confidence)
    confidence = sum(line.confidence for line in lines) / len(lines) if lines else 0.0
    return ExtractionResult(
        fields=parse(lines),
        raw_text="\n".join(line.text for line in lines),
        confidence=confidence,
        lines=lines,
    )


def extract_from_path(path: str | Path, settings: Settings = default_settings) -> ExtractionResult:
    return extract_from_bytes(Path(path).read_bytes(), settings)
