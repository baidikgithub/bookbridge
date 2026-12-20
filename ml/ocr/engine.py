"""Thin wrapper around Tesseract that returns text grouped into lines."""

import pytesseract
from PIL import Image

from ocr.models import Line


class OcrEngineError(RuntimeError):
    """Tesseract is missing or failed."""


def run_ocr(
    image: Image.Image, lang: str, psm: int, min_confidence: int, source: str = "gray"
) -> list[Line]:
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
    # Each word: (text, confidence, left, top, width, height).
    groups: dict[tuple[int, int, int], list[tuple[str, float, int, int, int, int]]] = {}
    for i, word in enumerate(data["text"]):
        word = word.strip()
        conf = float(data["conf"][i])
        if not word or conf < min_confidence:
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        groups.setdefault(key, []).append(
            (word, conf, data["left"][i], data["top"][i], data["width"][i], data["height"][i])
        )

    lines = []
    for words in groups.values():
        left = min(w[2] for w in words)
        top = min(w[3] for w in words)
        right = max(w[2] + w[4] for w in words)
        bottom = max(w[3] + w[5] for w in words)
        lines.append(
            Line(
                text=" ".join(w[0] for w in words),
                confidence=sum(w[1] for w in words) / len(words),
                height=sum(w[5] for w in words) / len(words),
                left=left,
                top=top,
                width=right - left,
                box_height=bottom - top,
                source=source,
            )
        )
    return lines
