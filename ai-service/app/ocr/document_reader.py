from dataclasses import dataclass
from typing import Literal

import fitz  # PyMuPDF

from app.config import Settings
from app.ocr.image_preprocess import DocumentProcessingError, preprocess_image_bytes
from app.ocr.paddle_ocr import OcrEngineName, ocr_engine
from app.security import SupportedMediaType


ExtractionMethod = Literal["pymupdf", "paddleocr", "rapidocr", "hybrid", "none"]


@dataclass
class ExtractedDocumentText:
    text: str
    page_count: int
    extraction_method: ExtractionMethod
    ocr_confidence: float | None
    warnings: list[str]


def _resolve_ocr_method(engine: OcrEngineName, has_native_text: bool) -> ExtractionMethod:
    if has_native_text and engine != "none":
        return "hybrid"
    if engine == "paddleocr":
        return "paddleocr"
    if engine == "rapidocr":
        return "rapidocr"
    return "pymupdf" if has_native_text else "none"


def extract_document_text(
    data: bytes,
    media_type: SupportedMediaType,
    settings: Settings,
) -> ExtractedDocumentText:
    warnings: list[str] = []

    if media_type == "pdf":
        try:
            doc = fitz.open(stream=data, filetype="pdf")
        except Exception as exc:
            raise DocumentProcessingError("CORRUPT_PDF", "Unable to parse PDF document", 400) from exc

        try:
            page_count = doc.page_count
            if page_count == 0:
                raise DocumentProcessingError("EMPTY_PDF", "PDF contains zero pages", 400)
            if page_count > settings.max_pdf_pages:
                raise DocumentProcessingError(
                    "PDF_PAGE_LIMIT_EXCEEDED",
                    f"PDF has {page_count} pages, exceeding limit of {settings.max_pdf_pages}",
                    413,
                )

            native_chunks: list[str] = []
            for page in doc:
                native_chunks.append(page.get_text("text"))

            native_text = "\n".join(native_chunks).strip()
            if len(native_text) >= 40:
                return ExtractedDocumentText(
                    text=native_text,
                    page_count=page_count,
                    extraction_method="pymupdf",
                    ocr_confidence=None,
                    warnings=warnings,
                )

            # Sparse or scanned PDF: render pages with PyMuPDF and run OpenCV + OCR fallback.
            ocr_chunks: list[str] = []
            ocr_scores: list[float] = []
            used_engine: OcrEngineName = "none"

            for page in doc:
                pix = page.get_pixmap(dpi=settings.pdf_render_dpi, alpha=False)
                if pix.width * pix.height > settings.max_image_pixels:
                    warnings.append("PDF_PAGE_PIXEL_LIMIT_SKIPPED")
                    continue
                img_bytes = pix.tobytes("png")
                preprocessed = preprocess_image_bytes(img_bytes, settings)
                ocr_res = ocr_engine.run_ocr(preprocessed)
                used_engine = ocr_res.engine
                warnings.extend(ocr_res.warnings)
                if ocr_res.text.strip():
                    ocr_chunks.append(ocr_res.text.strip())
                    ocr_scores.append(ocr_res.avg_confidence)

            combined = "\n".join(part for part in [native_text, "\n".join(ocr_chunks)] if part).strip()
            avg_ocr = sum(ocr_scores) / len(ocr_scores) if ocr_scores else None
            if avg_ocr is not None and avg_ocr < 0.65:
                warnings.append("LOW_OCR_CONFIDENCE")

            deduped_warnings = list(dict.fromkeys(warnings))
            return ExtractedDocumentText(
                text=combined,
                page_count=page_count,
                extraction_method=_resolve_ocr_method(used_engine, bool(native_text)),
                ocr_confidence=avg_ocr,
                warnings=deduped_warnings,
            )
        finally:
            doc.close()

    # Raster image (png, jpeg, webp)
    preprocessed = preprocess_image_bytes(data, settings)
    ocr_res = ocr_engine.run_ocr(preprocessed)
    warnings.extend(ocr_res.warnings)
    if ocr_res.text.strip() and ocr_res.avg_confidence < 0.65:
        warnings.append("LOW_OCR_CONFIDENCE")

    return ExtractedDocumentText(
        text=ocr_res.text.strip(),
        page_count=1,
        extraction_method=ocr_res.engine if ocr_res.engine != "none" else "none",
        ocr_confidence=ocr_res.avg_confidence if ocr_res.text.strip() else 0.0,
        warnings=list(dict.fromkeys(warnings)),
    )
