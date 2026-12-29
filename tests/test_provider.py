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


def test_redact_before_encoding(monkeypatch):
    import json
    from apps.api.investigator.provider import sanitize

    secret = 'fixture"encoded\\value'
    monkeypatch.setenv("GEMINI_API_KEY", secret)
    context = {
        "ticket": secret,
        "history": [{"log": "Bearer do-not-keep", "id": 7}],
        "stage": "triage",
    }
    content = json.dumps(sanitize(context))
    assert "encoded" not in content and "do-not-keep" not in content
    assert json.loads(content)["history"][0]["id"] == 7
    assert context["ticket"] == secret
