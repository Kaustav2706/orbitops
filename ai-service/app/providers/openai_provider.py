import httpx

from app.providers.base import (
    AIProvider,
    ProviderError,
    ProviderOutput,
    SYSTEM_EXTRACTION_PROMPT,
    build_user_prompt,
    parse_llm_json_payload,
)


class OpenAIProvider(AIProvider):
    def __init__(self, api_key: str, model: str = "gpt-4o-mini", timeout: float = 30.0) -> None:
        self._api_key = api_key
        self._model = model or "gpt-4o-mini"
        self._timeout = timeout

    async def extract_invoice_fields(self, raw_text: str) -> ProviderOutput:
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self._model,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_EXTRACTION_PROMPT},
                {"role": "user", "content": build_user_prompt(raw_text)},
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                res = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers=headers,
                    json=payload,
                )
        except httpx.TimeoutException as exc:
            raise ProviderError("AI_PROVIDER_TIMEOUT", "OpenAI request timed out", 504) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("AI_PROVIDER_UNAVAILABLE", "OpenAI request failed", 502) from exc

        if res.status_code >= 400:
            raise ProviderError(
                "AI_PROVIDER_ERROR",
                f"OpenAI returned HTTP {res.status_code}",
                502,
            )

        try:
            body = res.json()
            content = body["choices"][0]["message"]["content"]
        except Exception as exc:
            raise ProviderError(
                "MALFORMED_PROVIDER_RESPONSE",
                "Unexpected OpenAI response envelope",
                502,
            ) from exc

        return parse_llm_json_payload(str(content), provider="openai", model=self._model)
