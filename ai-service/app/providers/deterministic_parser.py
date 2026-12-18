from decimal import Decimal
import re

from app.providers.base import AIProvider, ProviderOutput
from app.schemas.extraction import ExtractedInvoiceFields, ExtractionConfidence


_VENDOR_RE = re.compile(r"(?:vendor|from|supplier|billed\s+by)\s*[:\-]\s*(.+)", re.IGNORECASE)
_INVOICE_NUM_RE = re.compile(
    r"(?:invoice\s*(?:#|no\.?|number)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,40})",
    re.IGNORECASE,
)
_INVOICE_DATE_RE = re.compile(
    r"(?:invoice\s*date|issue\s*date|dated)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)
_DUE_DATE_RE = re.compile(
    r"(?:due\s*date|payment\s*due)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)
_TOTAL_RE = re.compile(
    r"(?:total\s*(?:amount\s*due|due|amount)?|amount\s*due)\s*[:\-]?\s*(?:\$|USD\s*|USDC\s*)?([0-9][0-9,]*(?:\.[0-9]{1,7})?)",
    re.IGNORECASE,
)
_CURRENCY_RE = re.compile(r"\b(USDC|USD|EUR|GBP)\b", re.IGNORECASE)
_WALLET_RE = re.compile(r"\b(G[A-Z2-7]{55})\b")
_DESC_RE = re.compile(r"(?:description|memo|services?)\s*[:\-]\s*(.+)", re.IGNORECASE)


class DeterministicMockProvider(AIProvider):
    """Deterministic invoice field extractor for mock/test mode (no external LLM calls)."""

    async def extract_invoice_fields(self, raw_text: str) -> ProviderOutput:
        warnings: list[str] = []
        text = raw_text.strip()
        if not text:
            return ProviderOutput(
                extracted=ExtractedInvoiceFields(),
                confidence=ExtractionConfidence(overall=0.0),
                warnings=["EMPTY_DOCUMENT_TEXT"],
                provider="mock",
                model="deterministic-parser-v1",
            )

        vendor_match = _VENDOR_RE.search(text)
        vendor_name = vendor_match.group(1).strip()[:200] if vendor_match else None

        inv_match = _INVOICE_NUM_RE.search(text)
        invoice_number = inv_match.group(1).strip() if inv_match else None

        inv_date_match = _INVOICE_DATE_RE.search(text)
        invoice_date = inv_date_match.group(1) if inv_date_match else None

        due_date_match = _DUE_DATE_RE.search(text)
        due_date = due_date_match.group(1) if due_date_match else None

        total_match = _TOTAL_RE.search(text)
        total_amount: str | None = None
        if total_match:
            raw_num = total_match.group(1).replace(",", "")
            try:
                dec = Decimal(raw_num)
                if dec > 0:
                    total_amount = format(dec, "f")
                else:
                    warnings.append("NON_POSITIVE_EXTRACTED_AMOUNT")
            except Exception:
                warnings.append("INVALID_AMOUNT_FORMAT")

        currency_match = _CURRENCY_RE.search(text)
        currency = currency_match.group(1).upper() if currency_match else "USD"

        wallet_match = _WALLET_RE.search(text)
        destination_wallet = wallet_match.group(1) if wallet_match else None

        desc_match = _DESC_RE.search(text)
        description = desc_match.group(1).strip()[:1000] if desc_match else None

        if not vendor_name:
            warnings.append("MISSING_VENDOR_NAME")
        if not invoice_number:
            warnings.append("MISSING_INVOICE_NUMBER")
        if not total_amount:
            warnings.append("MISSING_TOTAL_AMOUNT")

        found_core = sum(
            1 for item in (vendor_name, invoice_number, total_amount) if item is not None
        )
        overall = round(found_core / 3.0 * 0.92, 2)

        extracted = ExtractedInvoiceFields(
            vendor_name=vendor_name,
            invoice_number=invoice_number,
            invoice_date=invoice_date,
            due_date=due_date,
            total_amount=total_amount,
            currency=currency,
            destination_wallet=destination_wallet,
            description=description,
        )

        confidence = ExtractionConfidence(
            overall=overall,
            vendor_name=0.9 if vendor_name else 0.0,
            invoice_number=0.95 if invoice_number else 0.0,
            invoice_date=0.9 if invoice_date else 0.0,
            due_date=0.9 if due_date else 0.0,
            total_amount=0.92 if total_amount else 0.0,
            currency=0.9 if currency_match else 0.5,
            destination_wallet=0.95 if destination_wallet else 0.0,
        )

        return ProviderOutput(
            extracted=extracted,
            confidence=confidence,
            warnings=warnings,
            provider="mock",
            model="deterministic-parser-v1",
        )
