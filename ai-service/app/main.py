import asyncio
import logging
import time
from typing import Annotated

import anyio
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile, status
from fastapi.responses import JSONResponse

from app.config import Settings, get_settings
from app.ocr.document_reader import DocumentProcessingError, extract_document_text
from app.providers.base import AIProvider, ProviderError
from app.providers.deterministic_parser import DeterministicMockProvider
from app.providers.gemini_provider import GeminiProvider
from app.providers.openai_provider import OpenAIProvider
from app.schemas.extraction import (
    ExtractedInvoiceFields,
    ExtractionConfidence,
    ExtractionMetadata,
    InvoiceExtractionResponse,
)
from app.security import detect_magic_type, detect_prompt_injection, verify_internal_service_key

logger = logging.getLogger("orbitops-ai-service")

_ALLOWED_MIME_BY_TYPE: dict[str, set[str]] = {
    "pdf": {"application/pdf"},
    "png": {"image/png"},
    "jpeg": {"image/jpeg"},
    "webp": {"image/webp"},
}


def get_provider(settings: Settings) -> AIProvider:
    if settings.ai_provider == "openai":
        return OpenAIProvider(
            api_key=settings.ai_api_key,
            model=settings.ai_model or "gpt-4o-mini",
            timeout=max(5.0, settings.extraction_timeout_seconds - 5.0),
        )
    if settings.ai_provider == "gemini":
        return GeminiProvider(
            api_key=settings.ai_api_key,
            model=settings.ai_model or "gemini-2.0-flash",
            timeout=max(5.0, settings.extraction_timeout_seconds - 5.0),
        )
    return DeterministicMockProvider()


async def read_bounded_upload(upload: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    chunk_size = 256 * 1024
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail={
                    "code": "FILE_TOO_LARGE",
                    "message": f"Uploaded file exceeds maximum allowed size of {max_bytes} bytes",
                },
            )
        chunks.append(chunk)

    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_FILE", "message": "Uploaded file is empty"},
        )
    return b"".join(chunks)


def create_ai_app(
    settings_override: Settings | None = None,
    provider_override: AIProvider | None = None,
) -> FastAPI:
    settings = settings_override or get_settings()
    logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))

    app = FastAPI(
        title="OrbitOps AI/OCR Extraction Service",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    extraction_semaphore = asyncio.Semaphore(settings.max_concurrent_extractions)

    def require_internal_auth(
        x_internal_service_key: Annotated[str | None, Header(alias="X-Internal-Service-Key")] = None,
    ) -> None:
        verify_internal_service_key(x_internal_service_key, settings.internal_service_secret)

    @app.exception_handler(DocumentProcessingError)
    async def handle_doc_error(_req: Request, exc: DocumentProcessingError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"success": False, "error": {"code": exc.code, "message": exc.message}},
        )

    @app.exception_handler(ProviderError)
    async def handle_provider_error(_req: Request, exc: ProviderError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"success": False, "error": {"code": exc.code, "message": exc.message}},
        )

    @app.get("/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok",
            "service": "orbitops-ai-service",
            "provider": settings.ai_provider,
        }

    @app.post(
        "/internal/v1/extract-invoice",
        response_model=InvoiceExtractionResponse,
        dependencies=[Depends(require_internal_auth)],
    )
    async def extract_invoice(
        request: Request,
        file: Annotated[UploadFile, File(...)],
        invoice_id: Annotated[str, Form(min_length=1, max_length=64)],
        mime_type: Annotated[str | None, Form(max_length=100)] = None,
        x_request_id: Annotated[str | None, Header(alias="X-Request-Id")] = None,
    ) -> InvoiceExtractionResponse:
        started = time.perf_counter()

        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > settings.max_file_bytes + 65_536:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail={"code": "PAYLOAD_TOO_LARGE", "message": "Request exceeds size limit"},
                    )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"code": "INVALID_CONTENT_LENGTH", "message": "Invalid Content-Length"},
                ) from exc

        data = await read_bounded_upload(file, settings.max_file_bytes)
        media_type = detect_magic_type(data)
        if media_type is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_FILE_SIGNATURE",
                    "message": "Unsupported or invalid file signature",
                },
            )

        declared_mime = (mime_type or file.content_type or "").split(";")[0].strip().lower()
        if declared_mime and declared_mime not in _ALLOWED_MIME_BY_TYPE[media_type]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "MIME_SIGNATURE_MISMATCH",
                    "message": f"MIME '{declared_mime}' does not match '{media_type}' signature",
                },
            )

        if extraction_semaphore.locked():
            logger.warning(
                "Extraction concurrency limit reached",
                extra={"request_id": x_request_id, "invoice_id": invoice_id},
            )

        async with extraction_semaphore:
            try:
                doc_text = await asyncio.wait_for(
                    anyio.to_thread.run_sync(extract_document_text, data, media_type, settings),
                    timeout=settings.extraction_timeout_seconds,
                )
            except asyncio.TimeoutError as exc:
                raise ProviderError("EXTRACTION_TIMEOUT", "Document OCR/parsing timed out", 504) from exc

            warnings = list(doc_text.warnings)
            if detect_prompt_injection(doc_text.text):
                warnings.append("PROMPT_INJECTION_DETECTED")

            provider = provider_override or get_provider(settings)
            if not doc_text.text.strip():
                latency_ms = int((time.perf_counter() - started) * 1000)
                warnings.append("NO_EXTRACTABLE_TEXT")
                logger.info(
                    "Extraction completed with empty document text",
                    extra={
                        "request_id": x_request_id,
                        "invoice_id": invoice_id,
                        "extraction_method": doc_text.extraction_method,
                        "latency_ms": latency_ms,
                    },
                )
                return InvoiceExtractionResponse(
                    extracted=ExtractedInvoiceFields(),
                    confidence=ExtractionConfidence(overall=0.0),
                    warnings=list(dict.fromkeys(warnings)),
                    meta=ExtractionMetadata(
                        provider=settings.ai_provider,
                        model=settings.ai_model or None,
                        extraction_method=doc_text.extraction_method,
                        page_count=doc_text.page_count,
                        latency_ms=latency_ms,
                    ),
                )

            try:
                provider_output = await asyncio.wait_for(
                    provider.extract_invoice_fields(doc_text.text),
                    timeout=settings.extraction_timeout_seconds,
                )
            except asyncio.TimeoutError as exc:
                raise ProviderError("AI_PROVIDER_TIMEOUT", "AI provider timed out", 504) from exc

            warnings.extend(provider_output.warnings)
            deduped_warnings = list(dict.fromkeys(warnings))
            latency_ms = int((time.perf_counter() - started) * 1000)

            logger.info(
                "Invoice extraction finished",
                extra={
                    "request_id": x_request_id,
                    "invoice_id": invoice_id,
                    "provider": provider_output.provider,
                    "extraction_method": doc_text.extraction_method,
                    "page_count": doc_text.page_count,
                    "latency_ms": latency_ms,
                    "warning_count": len(deduped_warnings),
                },
            )

            return InvoiceExtractionResponse(
                extracted=provider_output.extracted,
                confidence=provider_output.confidence,
                warnings=deduped_warnings,
                meta=ExtractionMetadata(
                    provider=provider_output.provider,
                    model=provider_output.model,
                    extraction_method=doc_text.extraction_method,
                    page_count=doc_text.page_count,
                    latency_ms=latency_ms,
                ),
            )

    return app


app = create_ai_app()
