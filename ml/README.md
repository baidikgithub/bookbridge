# BookBridge OCR

Reads a photo of a book cover or title page and pulls out the fields the Add Book form needs: ISBN, title, author, subject and grade range. Uses [Tesseract](https://github.com/tesseract-ocr/tesseract) for the OCR and simple rules to turn the text into fields.

## Folder layout

```
ml/
├── ocr/                 # the library
│   ├── config.py        # settings from environment variables
│   ├── models.py        # Line, BookFields, ExtractionResult
│   ├── preprocess.py    # EXIF rotation, grayscale, resize, contrast
│   ├── engine.py        # Tesseract wrapper, groups words into lines
│   ├── parser.py        # text -> ISBN, title, author, subject, grades
│   └── pipeline.py      # extract_from_bytes / extract_from_path
├── api/app.py           # FastAPI service: POST /ocr/extract
├── scripts/extract.py   # command-line tool
├── tests/               # parser tests (no Tesseract needed)
└── samples/             # put test photos here (git-ignored)
```

## Setup

```bash
brew install tesseract          # add tesseract-lang for non-English packs

cd ml
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Usage

Command line:

```bash
python -m scripts.extract samples/cover.jpg          # add --lines to see each OCR line
```

API:

```bash
uvicorn api.app:app --reload --port 8001

curl -F "image=@samples/cover.jpg" http://localhost:8001/ocr/extract
```

Response:

```json
{
  "fields": {
    "isbn": "9788174504937",
    "title": "Honeysuckle",
    "author": null,
    "subject": "English",
    "grade_from": 6,
    "grade_to": 6
  },
  "raw_text": "NCERT\nHoneysuckle\nTextbook in English for Class VI\n...",
  "confidence": 87.4
}
```

Any field it can't find is `null`. Subjects use the same list as the server (`allowedSubjects` in `server/internal/book/model.go`).

## Tests

```bash
pytest
```

## Settings

Set these as environment variables (see `.env.example`): `OCR_LANG` (default `eng`), `OCR_PSM` (default `3`, try `11` for covers with scattered text), `OCR_MIN_CONFIDENCE` (default `40`) and `OCR_MAX_UPLOAD_MB` (default `10`).
