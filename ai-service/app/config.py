from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = Field(default="127.0.0.1")
    port: int = Field(default=8000, ge=1, le=65535)
    log_level: str = Field(default="INFO")

    internal_service_secret: str = Field(min_length=32)

    max_file_mb: int = Field(default=10, ge=1, le=50)
    max_pdf_pages: int = Field(default=15, ge=1, le=100)
    max_image_pixels: int = Field(default=25_000_000, ge=100_000, le=100_000_000)
    pdf_render_dpi: int = Field(default=200, ge=72, le=300)
    max_concurrent_extractions: int = Field(default=4, ge=1, le=32)
    extraction_timeout_seconds: float = Field(default=40.0, ge=1.0, le=120.0)

    ai_provider: Literal["mock", "openai", "gemini"] = Field(default="mock")
    ai_api_key: str = Field(default="")
    ai_model: str = Field(default="")

    @property
    def max_file_bytes(self) -> int:
        return self.max_file_mb * 1024 * 1024

    @model_validator(mode="after")
    def validate_provider_key(self) -> "Settings":
        if self.ai_provider != "mock" and not self.ai_api_key.strip():
            raise ValueError(f"AI_API_KEY is required when AI_PROVIDER is '{self.ai_provider}'")
        return self


def get_settings() -> Settings:
    return Settings()
