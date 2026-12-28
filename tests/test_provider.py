import asyncio
import httpx
import pytest
from apps.api.investigator.provider import Gemini, Limits, Usage, ask, Blocked


def test_transport(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fixture-key")
    monkeypatch.setenv("GEMINI_MODEL", "mock")
    usage = Usage()

    async def post(self, url, **kwargs):
        assert "fixture-key" not in str(kwargs["json"])
        if usage.requests == 1:
            raise httpx.ReadTimeout("timeout")
        return httpx.Response(
            200,
            json={
                "usageMetadata": {"totalTokenCount": 72},
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"thought": True, "text": "excluded"},
                                {"functionCall": {"name": "list_files", "args": {}}},
                            ]
                        }
                    }
                ],
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", post)

    def run(limit):
        return asyncio.run(
            ask(Gemini(), usage, limit, "policy", {"text": "fixture-key"}, [], lambda: None)
        )

    assert run(Limits()) == {"operation": "list_files"}
    assert (usage.requests, usage.tokens, usage.unmetered) == (2, 72, 1)
    with pytest.raises(Blocked, match="model_budget"):
        run(Limits(tokens=70))
