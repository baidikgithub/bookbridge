"""Turn OCR lines into structured book fields.

Everything here is plain text processing, so it can be tested without Tesseract.
"""

import re

from ocr.models import BookFields, Line

# Must match allowedSubjects in server/internal/book/model.go.
SUBJECT_KEYWORDS: dict[str, list[str]] = {
    "Computer Science": ["computer science", "computer", "computing", "informatics", "coding", "programming"],
    "Mathematics": ["mathematics", "maths", "math", "algebra", "geometry", "arithmetic"],
    "Biology": ["biology", "botany", "zoology"],
    "Chemistry": ["chemistry"],
    "Physics": ["physics"],
    "Science": ["science", "evs", "environmental studies"],
    "Literature": ["literature", "poems", "poetry", "stories", "novel"],
    "English": ["english", "grammar"],
    "History": ["history"],
    "Geography": ["geography"],
}

_ROMAN = {"i": 1, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8,
          "ix": 9, "x": 10, "xi": 11, "xii": 12}
_GRADE_TOKEN = r"(\d{1,2}|xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)"
_GRADE_RE = re.compile(
    rf"\b(?:class(?:es)?|grades?|std|standard)\.?\s*[:\-]?\s*{_GRADE_TOKEN}\b"
    rf"(?:\s*(?:-|–|to|&|and)\s*{_GRADE_TOKEN}\b)?",
    re.IGNORECASE,
)
_ISBN_CANDIDATE_RE = re.compile(r"[0-9][0-9\s\-]{8,20}[0-9Xx]")
_AUTHOR_RE = re.compile(r"^\s*(?:written\s+by|authors?\s*[:\-]|by)\s+(.+)$", re.IGNORECASE)
_NOISE_RE = re.compile(r"\b(?:isbn|publish\w*|edition|price|rs)\b|₹|www\.|\.com\b", re.IGNORECASE)


def parse(lines: list[Line]) -> BookFields:
    text = "\n".join(line.text for line in lines)
    grade_from, grade_to = find_grades(text)
    return BookFields(
        isbn=find_isbn(text),
        title=find_title(lines),
        author=find_author(lines),
        subject=find_subject(text),
        grade_from=grade_from,
        grade_to=grade_to,
    )


# --- ISBN -------------------------------------------------------------------

def _valid_isbn10(digits: str) -> bool:
    if len(digits) != 10 or not digits[:9].isdigit():
        return False
    total = sum((10 - i) * int(d) for i, d in enumerate(digits[:9]))
    last = 10 if digits[9] in "Xx" else int(digits[9]) if digits[9].isdigit() else -1
    return last >= 0 and (total + last) % 11 == 0


def _valid_isbn13(digits: str) -> bool:
    if len(digits) != 13 or not digits.isdigit() or digits[:3] not in ("978", "979"):
        return False
    total = sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(digits))
    return total % 10 == 0


def find_isbn(text: str) -> str | None:
    """Return the first checksum-valid ISBN, preferring ISBN-13, digits only."""
    isbn10 = None
    for match in _ISBN_CANDIDATE_RE.finditer(text):
        digits = re.sub(r"[\s\-]", "", match.group()).upper()
        if _valid_isbn13(digits):
            return digits
        if isbn10 is None and _valid_isbn10(digits):
            isbn10 = digits
    return isbn10


# --- Grades -----------------------------------------------------------------

def _grade_value(token: str | None) -> int | None:
    if token is None:
        return None
    value = int(token) if token.isdigit() else _ROMAN.get(token.lower())
    return value if value is not None and 1 <= value <= 12 else None


def find_grades(text: str) -> tuple[int | None, int | None]:
    """Read "Class 5", "Grade VII", "Classes 6-8" and similar."""
    match = _GRADE_RE.search(text)
    if not match:
        return None, None
    low = _grade_value(match.group(1))
    high = _grade_value(match.group(2)) or low
    if low is None:
        return None, None
    return min(low, high), max(low, high)


# --- Subject ----------------------------------------------------------------

def find_subject(text: str) -> str | None:
    """Pick the server subject whose keyword appears earliest in the text."""
    lowered = text.lower()
    best: tuple[int, str] | None = None
    for subject, keywords in SUBJECT_KEYWORDS.items():
        for keyword in keywords:
            match = re.search(rf"\b{re.escape(keyword)}\b", lowered)
            if match and (best is None or match.start() < best[0]):
                best = (match.start(), subject)
    return best[1] if best else None


# --- Author and title -------------------------------------------------------

def _tidy(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip(" .,:;-|")
    return text.title() if text.isupper() else text


def find_author(lines: list[Line]) -> str | None:
    for line in lines:
        match = _AUTHOR_RE.match(line.text)
        if match:
            author = _tidy(match.group(1))
            if author:
                return author
    return None


def _is_title_candidate(line: Line) -> bool:
    letters = sum(ch.isalpha() for ch in line.text)
    return (
        letters >= 3
        and letters / max(len(line.text), 1) >= 0.5
        and not _AUTHOR_RE.match(line.text)
        and not _GRADE_RE.search(line.text)
        and not _NOISE_RE.search(line.text)
    )


def find_title(lines: list[Line]) -> str | None:
    """The title is usually the biggest text on the cover.

    Take the tallest candidate line, and join the line right after it when that
    line is almost as tall, since titles often wrap onto two lines.
    """
    candidates = [(i, line) for i, line in enumerate(lines) if _is_title_candidate(line)]
    if not candidates:
        return None
    index, tallest = max(candidates, key=lambda c: c[1].height)
    parts = [tallest.text]
    if index + 1 < len(lines):
        following = lines[index + 1]
        if _is_title_candidate(following) and following.height >= 0.8 * tallest.height:
            parts.append(following.text)
    return _tidy(" ".join(parts)) or None
