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


def preprocess(image: Image.Image) -> Image.Image:
    # Phone photos often carry rotation in EXIF instead of in the pixels.
    image = ImageOps.exif_transpose(image)
    image = image.convert("L")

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

    image = ImageOps.autocontrast(image, cutoff=1)
    image = image.filter(ImageFilter.SHARPEN)
    return image
