"""Data types shared across the OCR pipeline."""

from dataclasses import asdict, dataclass, field


@dataclass
class Line:
    """One line of text found by the OCR engine, in reading order."""

    text: str
    confidence: float  # mean word confidence, 0-100
    height: float  # mean word height in pixels; larger text is likely the title


@dataclass
class BookFields:
    """Fields that map onto the server's CreateBookInput."""

    isbn: str | None = None
    title: str | None = None
    author: str | None = None
    subject: str | None = None
    grade_from: int | None = None
    grade_to: int | None = None


@dataclass
class ExtractionResult:
    fields: BookFields
    raw_text: str
    confidence: float
    lines: list[Line] = field(default_factory=list)

    def to_dict(self, include_lines: bool = False) -> dict:
        data = {
            "fields": asdict(self.fields),
            "raw_text": self.raw_text,
            "confidence": round(self.confidence, 1),
        }
        if include_lines:
            data["lines"] = [asdict(line) for line in self.lines]
        return data
