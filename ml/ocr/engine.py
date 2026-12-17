"""Thin wrapper around Tesseract that returns text grouped into lines."""

import pytesseract
from PIL import Image

from ocr.models import Line


class OcrEngineError(RuntimeError):
    """Tesseract is missing or failed."""


def run_ocr(image: Image.Image, lang: str, psm: int, min_confidence: int) -> list[Line]:
    try:
        data = pytesseract.image_to_data(
            image,
            lang=lang,
            config=f"--psm {psm}",
            output_type=pytesseract.Output.DICT,
        )
    except pytesseract.TesseractNotFoundError as exc:
        raise OcrEngineError(
            "Tesseract is not installed. On macOS run: brew install tesseract"
        ) from exc
    except pytesseract.TesseractError as exc:
        raise OcrEngineError(f"Tesseract failed: {exc}") from exc

    # Words come back in reading order; group them by (block, paragraph, line).
    groups: dict[tuple[int, int, int], list[tuple[str, float, int]]] = {}
    for i, word in enumerate(data["text"]):
        word = word.strip()
        conf = float(data["conf"][i])
        if not word or conf < min_confidence:
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        groups.setdefault(key, []).append((word, conf, data["height"][i]))

    lines = []
    for words in groups.values():
        lines.append(
            Line(
                text=" ".join(w for w, _, _ in words),
                confidence=sum(c for _, c, _ in words) / len(words),
                height=sum(h for _, _, h in words) / len(words),
            )
        )
    return lines
