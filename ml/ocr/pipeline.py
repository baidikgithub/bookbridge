"""End-to-end extraction: image bytes -> preprocess -> OCR -> parse."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ocr.config import Settings, settings as default_settings
from ocr.engine import run_ocr
from ocr.merge import merge_lines
from ocr.models import ExtractionResult
from ocr.parser import parse
from ocr.preprocess import load_image, preprocess_variants


def extract_from_bytes(data: bytes, settings: Settings = default_settings) -> ExtractionResult:
    variants = preprocess_variants(load_image(data))
    # Tesseract runs as a separate process per call, so threads read the variants in parallel.
    with ThreadPoolExecutor(max_workers=len(variants)) as pool:
        passes = list(
            pool.map(
                lambda v: run_ocr(v[1], settings.lang, settings.psm, settings.min_confidence, source=v[0]),
                variants,
            )
        )
    lines = merge_lines(passes)
    confidence = sum(line.confidence for line in lines) / len(lines) if lines else 0.0
    return ExtractionResult(
        fields=parse(lines),
        raw_text="\n".join(line.text for line in lines),
        confidence=confidence,
        lines=lines,
    )


def extract_from_path(path: str | Path, settings: Settings = default_settings) -> ExtractionResult:
    return extract_from_bytes(Path(path).read_bytes(), settings)
