"""Run OCR on one or more images from the command line.

Usage (from the ml/ folder):
    python -m scripts.extract samples/cover.jpg
    python -m scripts.extract samples/*.jpg --lines
"""

import argparse
import json
import sys

from ocr.engine import OcrEngineError
from ocr.pipeline import extract_from_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract book details from cover photos.")
    parser.add_argument("images", nargs="+", help="image files to read")
    parser.add_argument("--lines", action="store_true", help="include each OCR line in the output")
    args = parser.parse_args()

    exit_code = 0
    for path in args.images:
        try:
            result = extract_from_path(path)
            output = {"image": path, **result.to_dict(include_lines=args.lines)}
        except (OSError, ValueError, OcrEngineError) as exc:
            output = {"image": path, "error": str(exc)}
            exit_code = 1
        print(json.dumps(output, indent=2, ensure_ascii=False))
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
