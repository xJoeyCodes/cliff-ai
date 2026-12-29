"""Stateless function calling. Never forward model thoughts or raw exceptions."""

import asyncio
import json
import os
import ssl
import re
from typing import Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, PositiveInt


class Limits(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", strict=True)
    seconds: PositiveInt = 300
    requests: PositiveInt = 16
    tokens: PositiveInt = 64000
    calls: PositiveInt = 32
    attempts: PositiveInt = 2
    retries: int = Field(default=1, ge=0, le=3)
    timeout: PositiveInt = 30


class Usage(BaseModel):
    requests: int = 0
    tokens: int = 0
    unmetered: int = 0
    calls: int = 0
    attempts: int = 0
    elapsed: float = 0


class Blocked(Exception):
    pass


class Provider(Protocol):
    name: str

    async def request(
        self, instruction: str, data: str, tools: list[dict], usage: Usage, limits: Limits
    ) -> dict: ...


def clean(text: str):
    for name in ("GEMINI_API_KEY", "CLIFF_ENGINEER_TOKEN", "CLIFF_SUPPORT_TOKEN"):
        value = os.getenv(name)
        if value:
            text = text.replace(value, "[redacted]")
    text = re.sub(r"(?i)(?:bearer|basic)\s+[^\s,]+", "[redacted]", text)
    return re.sub(
        r"(?i)(?:bearer\s+|AIza|(?:api[_-]?key|password|secret|authorization|token)[\s\"':=]+)[^\s,]+",
        "[redacted]",
        text,
    )


def sanitize(value):
    if isinstance(value, dict):
        return {clean(key): sanitize(item) for key, item in value.items()}
    if isinstance(value, list):
        return [sanitize(item) for item in value]
    return clean(value) if isinstance(value, str) else value


class Gemini:
    def __init__(self):
        model = os.environ["GEMINI_MODEL"]
        if not re.fullmatch(r"[a-zA-Z0-9._-]{1,100}", model) or not os.environ.get(
            "GEMINI_API_KEY"
        ):
            raise Blocked("configuration")
        self.name = "gemini/" + model
        self.url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        )

    async def request(self, instruction, data, tools, usage, limits):
        body = {
            "systemInstruction": {"parts": [{"text": instruction}]},
            "contents": [{"role": "user", "parts": [{"text": data}]}],
            "tools": [{"functionDeclarations": tools}],
            "toolConfig": {"functionCallingConfig": {"mode": "ANY"}},
            "generationConfig": {"maxOutputTokens": 2048, "candidateCount": 1},
        }
        async with httpx.AsyncClient(
            timeout=limits.timeout, trust_env=False, verify=ssl.create_default_context()
        ) as client:
            response = await client.post(
                self.url, json=body, headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]}
            )
            if response.status_code in (429, 500, 502, 503, 504):
                raise httpx.TransportError("temporary")
            if response.is_error:
                raise Blocked("provider_error")
            payload = response.json()
            count = payload["usageMetadata"]["totalTokenCount"]
            if type(count) is not int or count <= 0:
                raise ValueError()
            usage.tokens += count
            usage.unmetered -= 1
            functions = [
                p["functionCall"]
                for p in payload["candidates"][0]["content"]["parts"]
                if "functionCall" in p and not p.get("thought")
            ]
            if len(functions) != 1:
                raise ValueError()
            fn = functions[0]
            return {**fn.get("args", {}), "operation": fn["name"]}


async def ask(provider, usage, limits, instruction, context, tools, retry):
    # Redact individual strings before JSON escaping. Editing serialized JSON can
    # consume closing quotes or miss credentials containing a slash or quote.
    data = json.dumps(sanitize(context), ensure_ascii=False)
    if len(data) > 48000:
        raise Blocked("context_limit")
    for index in range(limits.retries + 1):
        if usage.requests >= limits.requests or usage.tokens >= limits.tokens:
            raise Blocked("model_budget")
        usage.requests += 1
        usage.unmetered += 1
        try:
            async with asyncio.timeout(limits.timeout):
                value = await provider.request(instruction, data, tools, usage, limits)
            if usage.tokens > limits.tokens:
                raise Blocked("token_budget")
            if not isinstance(value, dict) or len(json.dumps(value)) > 6000:
                raise ValueError()
            return value
        except (httpx.TransportError, TimeoutError):
            if index == limits.retries:
                raise Blocked("provider_timeout_or_transport") from None
            retry()
            await asyncio.sleep(0.2 * (2**index))
        except (ValueError, KeyError, TypeError, IndexError):
            raise Blocked("invalid_output") from None
