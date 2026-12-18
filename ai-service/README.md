# OrbitOps AI/OCR Service (`ai-service`)

Stateless Python FastAPI service responsible for PDF parsing (**PyMuPDF**), image preprocessing (**OpenCV**), OCR fallback (**PaddleOCR** / **RapidOCR** ONNX runtime), Pydantic v2 schema validation, and LLM provider adapters (`mock`, `openai`, `gemini`).

> **Security Boundary:** `ai-service` has **no** database credentials, **no** Prisma/PostgreSQL access, and **no** Stellar signing capability. It accepts authenticated internal multipart requests from the Node.js backend (`X-Internal-Service-Key`), validates file magic bytes and resource limits, and returns structured extraction payloads using exact decimal strings.

---

## Setup & Local Run

1. Create and activate a virtual environment:
   ```bash
   python -m venv .venv
   # Windows PowerShell:
   .\.venv\Scripts\Activate.ps1
   ```
2. Install dependencies:
   ```bash
   pip install -e ".[dev]"
   ```
   *(On Python <= 3.12 Linux/macOS/Windows environments where `paddlepaddle` wheels are published, install optional `.[paddle]` for native `paddleocr`; on Python 3.14, `rapidocr-onnxruntime` runs PaddleOCR PP-OCR ONNX models.)*
3. Configure `.env` from `.env.example` (bind `HOST=127.0.0.1` and match `INTERNAL_SERVICE_SECRET` with `backend/.env` `AI_SERVICE_SECRET`).
4. Start the service:
   ```bash
   uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
5. Run tests:
   ```bash
   pytest -v
   ```
