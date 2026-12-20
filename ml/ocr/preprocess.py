"""Image clean-up that improves Tesseract accuracy on phone photos."""

import io

from PIL import Image, ImageFilter, ImageOps

# Tesseract works best when text is at least ~20px tall.
MIN_SIDE_PX = 1200
MAX_SIDE_PX = 3000


def load_image(data: bytes) -> Image.Image:
    """Open image bytes, raising ValueError if they are not an image."""
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except Exception as exc:  # Pillow raises several error types
        raise ValueError("file is not a readable image") from exc
    return image


def _normalize(image: Image.Image) -> Image.Image:
    """Undo EXIF rotation and scale so text is a size Tesseract reads well."""
    # Phone photos often carry rotation in EXIF instead of in the pixels.
    image = ImageOps.exif_transpose(image).convert("RGB")

    shortest, longest = min(image.size), max(image.size)
    if shortest < MIN_SIDE_PX:
        scale = MIN_SIDE_PX / shortest
    elif longest > MAX_SIDE_PX:
        scale = MAX_SIDE_PX / longest
    else:
        scale = 1.0
    if scale != 1.0:
        size = (round(image.width * scale), round(image.height * scale))
        image = image.resize(size, Image.Resampling.LANCZOS)
    return image


def _enhance(channel: Image.Image) -> Image.Image:
    channel = ImageOps.autocontrast(channel, cutoff=1)
    return channel.filter(ImageFilter.SHARPEN)


def preprocess(image: Image.Image) -> Image.Image:
    """One grayscale image, ready for OCR."""
    return _enhance(_normalize(image).convert("L"))


def preprocess_variants(image: Image.Image) -> list[tuple[str, Image.Image]]:
    """Grayscale plus each colour channel on its own, all the same size.

    Covers often put coloured text on a coloured background of about the same
    brightness (navy on blue, pink on teal). Grayscale turns that into grey on
    grey, but one of the R, G or B channels usually still has strong contrast.
    """
    rgb = _normalize(image)
    red, green, blue = rgb.split()
    return [
        ("gray", _enhance(rgb.convert("L"))),
        ("red", _enhance(red)),
        ("green", _enhance(green)),
        ("blue", _enhance(blue)),
    ]
