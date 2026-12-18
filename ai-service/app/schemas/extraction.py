from decimal import Decimal, InvalidOperation
import re
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator


_CURRENCY_CLEAN_RE = re.compile(r"[,$\s]")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def parse_exact_decimal_string(value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("Boolean is not a valid decimal amount")
    if isinstance(value, float):
        # Reject raw imprecise floats if passed directly in Python; callers must pass str or Decimal.
        raise ValueError("Floating-point values are forbidden for monetary amounts; use decimal strings")

    if isinstance(value, Decimal):
        dec = value
    elif isinstance(value, int):
        dec = Decimal(value)
    elif isinstance(value, str):
        cleaned = _CURRENCY_CLEAN_RE.sub("", value.strip())
        if not cleaned:
            return None
        try:
            dec = Decimal(cleaned)
        except InvalidOperation as exc:
            raise ValueError(f"Invalid decimal amount string: '{value}'") from exc
    else:
        raise ValueError("Unsupported monetary value type")

    if not dec.is_finite():
        raise ValueError("Monetary amount must be finite")

    # Normalize without scientific notation and limit to Stellar 7-decimal precision.
    exponent = dec.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -7:
        raise ValueError("Monetary amount exceeds 7 decimal places")

    text = format(dec, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


DecimalString = Annotated[str | None, BeforeValidator(parse_exact_decimal_string)]


class ExtractedLineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(min_length=1, max_length=500)
    quantity: DecimalString = None
    unit_price: DecimalString = None
    line_total: DecimalString = None


class ExtractedInvoiceFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    vendor_name: str | None = Field(default=None, max_length=200)
    invoice_number: str | None = Field(default=None, max_length=100)
    invoice_date: str | None = Field(default=None, max_length=32)
    due_date: str | None = Field(default=None, max_length=32)
    total_amount: DecimalString = None
    currency: str | None = Field(default=None, max_length=10)
    destination_wallet: str | None = Field(default=None, max_length=64)
    description: str | None = Field(default=None, max_length=1000)
    line_items: list[ExtractedLineItem] = Field(default_factory=list)

    @field_validator("invoice_date", "due_date")
    @classmethod
    def validate_iso_date(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip()
        if not stripped:
            return None
        if not _DATE_RE.match(stripped):
            return None
        return stripped

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, v: str | None) -> str | None:
        if v is None:
            return None
        stripped = v.strip().upper()
        return stripped if stripped else None


class ExtractionConfidence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    overall: float = Field(ge=0.0, le=1.0)
    vendor_name: float = Field(default=0.0, ge=0.0, le=1.0)
    invoice_number: float = Field(default=0.0, ge=0.0, le=1.0)
    invoice_date: float = Field(default=0.0, ge=0.0, le=1.0)
    due_date: float = Field(default=0.0, ge=0.0, le=1.0)
    total_amount: float = Field(default=0.0, ge=0.0, le=1.0)
    currency: float = Field(default=0.0, ge=0.0, le=1.0)
    destination_wallet: float = Field(default=0.0, ge=0.0, le=1.0)


class ExtractionMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str
    model: str | None = None
    extraction_method: Literal["pymupdf", "paddleocr", "rapidocr", "hybrid", "none"]
    page_count: int = Field(ge=0)
    latency_ms: int = Field(ge=0)


class InvoiceExtractionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    extracted: ExtractedInvoiceFields
    confidence: ExtractionConfidence
    warnings: list[str] = Field(default_factory=list)
    meta: ExtractionMetadata
