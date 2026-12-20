"""Combine the lines read from several versions of the same image.

Plain text processing on line boxes, so it can be tested without Tesseract.
"""

from ocr.models import Line

# Two lines this much overlapped (intersection over the smaller box) are the same text.
SAME_LINE_OVERLAP = 0.5


def _overlap(a: Line, b: Line) -> float:
    width = min(a.right, b.right) - max(a.left, b.left)
    height = min(a.bottom, b.bottom) - max(a.top, b.top)
    if width <= 0 or height <= 0:
        return 0.0
    smaller = min(a.width * a.box_height, b.width * b.box_height)
    return (width * height) / smaller if smaller > 0 else 0.0


def _score(line: Line) -> float:
    # Prefer confident readings, but a reading that found more letters can beat a
    # slightly more confident one that dropped a word.
    letters = sum(ch.isalpha() for ch in line.text)
    return line.confidence + letters * 0.5


def merge_lines(passes: list[list[Line]]) -> list[Line]:
    """Keep the best reading of each spot on the image, in reading order.

    Lines from different passes that cover the same area are the same text read
    more or less well; the most confident one wins. A line only one pass could
    read (for example navy text that only shows in the blue channel) is kept.
    """
    candidates = sorted((line for lines in passes for line in lines), key=_score, reverse=True)
    kept: list[Line] = []
    for line in candidates:
        if all(_overlap(line, other) < SAME_LINE_OVERLAP for other in kept):
            kept.append(line)
    # Reading order: top to bottom, then left to right.
    kept.sort(key=lambda l: (l.top, l.left))
    return kept
