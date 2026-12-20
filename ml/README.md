# BookBridge OCR

Reads a photo of a book cover or title page and pulls out the fields the Add Book form needs: ISBN, title, author, subject and grade range. Uses [Tesseract](https://github.com/tesseract-ocr/tesseract) for the OCR and simple rules to turn the text into fields.

## Folder layout

```
ml/
├── ocr/                 # the library
│   ├── config.py        # settings from environment variables
│   ├── models.py        # Line, BookFields, ExtractionResult
│   ├── preprocess.py    # EXIF rotation, resize, contrast; grayscale + R/G/B variants
│   ├── engine.py        # Tesseract wrapper, groups words into lines with boxes
│   ├── merge.py         # keeps the best reading of each line across variants
│   ├── parser.py        # text -> ISBN, title, author, subject, grades
│   └── pipeline.py      # extract_from_bytes / extract_from_path
├── api/app.py           # FastAPI service: POST /ocr/extract
├── scripts/extract.py   # command-line tool
├── scripts/evaluate.py  # scores extraction against eval/labels.json
├── eval/                # labels.json (committed) and images/ (git-ignored)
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

## How it reads a cover

Each photo is read four times, in parallel: in grayscale and in each colour channel on its own. Coloured text on a background of similar brightness (navy on blue, pink on teal) turns grey-on-grey in grayscale but usually stays sharp in one channel. Lines from the four passes that cover the same area are merged, keeping the most confident reading.

The mobile app doesn't call this service directly: the Go server's `POST /scan/cover` forwards the photo here (`OCR_URL`, default `http://localhost:8001`) and, if an ISBN is found, fills the fields from Open Library or Google Books instead.

## Measuring accuracy

`eval/labels.json` lists the expected fields for each image in `eval/images/`, judged from what is printed on the cover. Run the scorer before and after a change to see whether it helped:

```bash
python -m scripts.evaluate --save eval/baseline.json     # before the change
python -m scripts.evaluate --baseline eval/baseline.json # after: shows +/- per field
```

It prints the accuracy for each field, a stricter score (of the fields that should be filled, how many were), and every mistake. Each scored field is **correct**, **wrong** (filled in, wrong value), **missed** (left empty) or **false fill** (filled in when the cover shows nothing). Wrong values and false fills cost the most, since a volunteer has to spot them.

To add an image, put it in `eval/images/` and add an entry to `labels.json`:

- Set a field to `null` if the cover doesn't show it (it must come back empty); leave the field out if it can't be judged from the cover (for example the subject of a novel).
- `title` and `author` may list several accepted answers; they match ignoring case and punctuation, at 90% similarity.
- Mark phone photos `"source": "photo"`, so `--source photo` scores just those. The current set is clean catalogue scans from Open Library, which are smaller and sharper than real photos; phone photos taken in the app are what matter most.

## Tests

```bash
pytest
```

## Settings

Set these as environment variables (see `.env.example`): `OCR_LANG` (default `eng`), `OCR_PSM` (default `3`, try `11` for covers with scattered text), `OCR_MIN_CONFIDENCE` (default `40`) and `OCR_MAX_UPLOAD_MB` (default `25`).
