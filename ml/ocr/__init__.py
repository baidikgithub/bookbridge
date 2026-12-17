"""OCR extraction of book details from cover and title-page photos."""

from ocr.models import BookFields, ExtractionResult, Line
from ocr.pipeline import extract_from_bytes, extract_from_path

__all__ = [
    "BookFields",
    "ExtractionResult",
    "Line",
    "extract_from_bytes",
    "extract_from_path",
]
