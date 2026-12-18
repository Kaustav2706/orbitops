import httpx

from app.providers.base import (
    AIProvider,
    ProviderError,
    ProviderOutput,
    SYSTEM_EXTRACTION_PROMPT,
    build_user_prompt,
    parse_llm_json_payload,
)


class GeminiProvider(AIProvider):
    def __init__(
        self,
        api_key: str,
        model: str = "gemini-2.0-flash",
        timeout: float = 30.0,
    ) -> None:
        self._api_key = api_key
        self._model = model or "gemini-2.0-flash"
        self._timeout = timeout

    async def extract_invoice_fields(self, raw_text: str) -> ProviderOutput:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._model}:generateContent"
        )
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self._api_key,
        }
        payload = {
            "system_instruction": {"parts": [{"text": SYSTEM_EXTRACTION_PROMPT}]},
            "contents": [{"parts": [{"text": build_user_prompt(raw_text)}]}],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
            },
        }

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                res = await client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException as exc:
            raise ProviderError("AI_PROVIDER_TIMEOUT", "Gemini request timed out", 504) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("AI_PROVIDER_UNAVAILABLE", "Gemini request failed", 502) from exc

        if res.status_code >= 400:
            raise ProviderError(
                "AI_PROVIDER_ERROR",
                f"Gemini returned HTTP {res.status_code}",
                502,
            )

        try:
            body = res.json()
            content = body["candidates"][0]["content"]["parts"][0]["text"]
        except Exception as exc:
            raise ProviderError(
                "MALFORMED_PROVIDER_RESPONSE",
                "Unexpected Gemini response envelope",
                502,
            ) from exc

        return parse_llm_json_payload(str(content), provider="gemini", model=self._model)
