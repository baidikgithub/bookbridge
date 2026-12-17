"""HTTP API so the mobile app can send a cover photo and prefill the Add Book form.

Run from the ml/ folder:  uvicorn api.app:app --reload --port 8001
"""

from fastapi import FastAPI, File, HTTPException, Query, UploadFile

from ocr.config import settings
from ocr.engine import OcrEngineError
from ocr.pipeline import extract_from_bytes

app = FastAPI(title="BookBridge OCR", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/ocr/extract")
async def extract(
    image: UploadFile = File(..., description="Photo of a book cover or title page"),
    include_lines: bool = Query(False, description="Also return each OCR line, for debugging"),
) -> dict:
    max_bytes = settings.max_upload_mb * 1024 * 1024
    data = await image.read(max_bytes + 1)
    if not data:
        raise HTTPException(status_code=400, detail="image is empty")
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail=f"image is larger than {settings.max_upload_mb} MB")

    try:
        result = extract_from_bytes(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except OcrEngineError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return result.to_dict(include_lines=include_lines)
