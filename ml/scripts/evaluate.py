"""Score the extractor against labelled cover images.

Usage (from the ml/ folder):
    python -m scripts.evaluate                       # all images in eval/labels.json
    python -m scripts.evaluate --source photo        # only phone photos
    python -m scripts.evaluate --save eval/baseline.json
    python -m scripts.evaluate --baseline eval/baseline.json   # show change since then

Each scored field ends up as one of:
    correct     right value, or correctly left empty
    wrong       filled in, but with the wrong value
    missed      should have a value, came back empty
    false fill  should be empty, but something was filled in

Wrong values and false fills are the costly ones: they prefill the form with something
the volunteer has to notice and fix. An empty field just gets typed in.
"""

import argparse
import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

from ocr.engine import OcrEngineError
from ocr.models import BookFields
from ocr.pipeline import extract_from_path

FIELDS = ["isbn", "title", "author", "subject", "grades"]
TEXT_FIELDS = {"title", "author"}
# Title and author count as correct at this similarity (0-1) after normalising, so one
# misread letter in a long title still passes but "the (ove" for "the Love" does not.
TEXT_MATCH = 0.9

OUTCOMES = ["correct", "wrong", "missed", "false fill"]
EVAL_DIR = Path(__file__).resolve().parent.parent / "eval"


def normalise(text: str) -> str:
    """Lowercase, with punctuation and repeated spaces removed."""
    text = re.sub(r"[^\w\s]", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


def similarity(a: str, b: str) -> float:
    return SequenceMatcher(None, normalise(a), normalise(b)).ratio()


def predicted_value(fields: BookFields, field: str):
    if field == "grades":
        if fields.grade_from is None and fields.grade_to is None:
            return None
        return [fields.grade_from, fields.grade_to]
    return getattr(fields, field)


def score_field(field: str, expected, got) -> str:
    """Compare one field. expected may be a value, a list of accepted values, or None."""
    if expected is None:
        return "correct" if got is None else "false fill"
    if got is None:
        return "missed"
    if field == "grades":
        return "correct" if list(got) == list(expected) else "wrong"
    accepted = expected if isinstance(expected, list) else [expected]
    if field in TEXT_FIELDS:
        best = max(similarity(str(got), str(a)) for a in accepted)
        return "correct" if best >= TEXT_MATCH else "wrong"
    return "correct" if any(normalise(str(got)) == normalise(str(a)) for a in accepted) else "wrong"


def evaluate(labels: list[dict], images_dir: Path) -> dict:
    per_field = {f: Counter() for f in FIELDS}
    images = []
    for item in labels:
        path = images_dir / item["file"]
        record = {"file": item["file"], "source": item.get("source"), "fields": {}}
        try:
            result = extract_from_path(path)
        except (OSError, ValueError, OcrEngineError) as exc:
            record["error"] = str(exc)
            images.append(record)
            continue
        for field in FIELDS:
            if field not in item["expected"]:
                continue  # not scored for this image
            expected = item["expected"][field]
            got = predicted_value(result.fields, field)
            outcome = score_field(field, expected, got)
            per_field[field][outcome] += 1
            record["fields"][field] = {"expected": expected, "got": got, "outcome": outcome}
        images.append(record)
    return {"per_field": {f: dict(c) for f, c in per_field.items()}, "images": images}


def accuracy(counts: dict) -> float | None:
    total = sum(counts.values())
    return counts.get("correct", 0) / total if total else None


def fmt_pct(value: float | None) -> str:
    return "  -  " if value is None else f"{value * 100:4.0f}%"


def print_report(report: dict, baseline: dict | None) -> None:
    errors = [img for img in report["images"] if "error" in img]
    scored = len(report["images"]) - len(errors)
    print(f"\n{scored} images scored" + (f", {len(errors)} failed" if errors else ""))
    for img in errors:
        print(f"  ! {img['file']}: {img['error']}")

    header = f"\n{'field':<9}{'accuracy':>9}" + "".join(f"{o:>12}" for o in OUTCOMES)
    if baseline:
        header += f"{'vs baseline':>13}"
    print(header)
    total = Counter()
    for field in FIELDS:
        counts = report["per_field"][field]
        total.update(counts)
        row = f"{field:<9}{fmt_pct(accuracy(counts)):>9}" + "".join(f"{counts.get(o, 0):>12}" for o in OUTCOMES)
        if baseline:
            row += f"{_delta(accuracy(counts), accuracy(baseline['per_field'].get(field, {}))):>13}"
        print(row)
    overall = accuracy(dict(total))
    row = f"{'overall':<9}{fmt_pct(overall):>9}" + "".join(f"{total.get(o, 0):>12}" for o in OUTCOMES)
    if baseline:
        base_total = Counter()
        for counts in baseline["per_field"].values():
            base_total.update(counts)
        row += f"{_delta(overall, accuracy(dict(base_total))):>13}"
    print(row)

    # The overall score counts correctly-empty fields, which are easy (most covers show no
    # ISBN). This is the harder number: of the fields that should be filled, how many were.
    filled = [r for img in report["images"] for r in img["fields"].values() if r["expected"] is not None]
    right = sum(r["outcome"] == "correct" for r in filled)
    line = f"\nFields that should be filled: {right} of {len(filled)} right ({fmt_pct(right / len(filled) if filled else None).strip()})"
    if baseline:
        base = [r for img in baseline["images"] for r in img.get("fields", {}).values() if r["expected"] is not None]
        base_right = sum(r["outcome"] == "correct" for r in base)
        line += f", {_delta(right / len(filled) if filled else None, base_right / len(base) if base else None)} vs baseline"
    print(line)

    print("\nMistakes:")
    any_mistake = False
    for img in report["images"]:
        for field, r in img["fields"].items():
            if r["outcome"] != "correct":
                any_mistake = True
                print(f"  {img['file']:<28} {field:<8} {r['outcome']:<11} "
                      f"expected {json.dumps(r['expected'], ensure_ascii=False)}  "
                      f"got {json.dumps(r['got'], ensure_ascii=False)}")
    if not any_mistake:
        print("  none")


def _delta(now: float | None, before: float | None) -> str:
    if now is None or before is None:
        return "-"
    change = (now - before) * 100
    return "same" if abs(change) < 0.5 else f"{change:+.0f} pts"


def main() -> int:
    parser = argparse.ArgumentParser(description="Score OCR extraction against labelled covers.")
    parser.add_argument("--labels", type=Path, default=EVAL_DIR / "labels.json")
    parser.add_argument("--images", type=Path, default=EVAL_DIR / "images")
    parser.add_argument("--source", choices=["photo", "catalogue"], help="only score images of this kind")
    parser.add_argument("--save", type=Path, help="write the full results as JSON, e.g. to use as a baseline")
    parser.add_argument("--baseline", type=Path, help="earlier --save output to compare against")
    args = parser.parse_args()

    labels = json.loads(args.labels.read_text())["images"]
    if args.source:
        labels = [item for item in labels if item.get("source") == args.source]
    if not labels:
        print("No labelled images to score.", file=sys.stderr)
        return 1

    report = evaluate(labels, args.images)
    baseline = json.loads(args.baseline.read_text()) if args.baseline else None
    print_report(report, baseline)
    if args.save:
        args.save.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
        print(f"\nSaved results to {args.save}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
