import io
import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError

from app.config import Settings


class DocumentProcessingError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def preprocess_image_bytes(data: bytes, settings: Settings) -> np.ndarray:
    Image.MAX_IMAGE_PIXELS = settings.max_image_pixels
    try:
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            if width <= 0 or height <= 0:
                raise DocumentProcessingError("INVALID_IMAGE", "Image has zero dimensions", 400)
            if width * height > settings.max_image_pixels:
                raise DocumentProcessingError(
                    "IMAGE_DIMENSIONS_EXCEEDED",
                    f"Image exceeds maximum pixel count of {settings.max_image_pixels}",
                    413,
                )
            rgb = img.convert("RGB")
            arr = np.array(rgb)
    except Image.DecompressionBombError as exc:
        raise DocumentProcessingError(
            "IMAGE_DECOMPRESSION_BOMB",
            "Image exceeds maximum safe pixel limit",
            413,
        ) from exc
    except (UnidentifiedImageError, OSError) as exc:
        raise DocumentProcessingError("CORRUPT_IMAGE", "Unable to decode image file", 400) from exc

    # Convert RGB -> Grayscale -> CLAHE contrast normalization -> mild denoise -> RGB for OCR.
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    denoised = cv2.fastNlMeansDenoising(enhanced, h=7, templateWindowSize=7, searchWindowSize=21)

    h, w = denoised.shape
    if min(h, w) < 600:
        scale = 2.0
        denoised = cv2.resize(
            denoised,
            (int(w * scale), int(h * scale)),
            interpolation=cv2.INTER_CUBIC,
        )

    return cv2.cvtColor(denoised, cv2.COLOR_GRAY2RGB)
