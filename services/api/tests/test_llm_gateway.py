"""LLM gateway: priority order, failover on quota exhaustion, cooldown, and rule-based fallback."""

from __future__ import annotations

import pytest

from tw_api.modules.ai import gateway as gw
from tw_api.modules.ai.gateway import ProviderError, gateway

from .conftest import EMA_DSL


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    for p in gw.PROVIDERS.values():
        monkeypatch.delenv(p.key_env, raising=False)
    monkeypatch.setenv("LLM_PRIORITY", "gemini,groq,openrouter")
    gateway.reset()
    yield
    gateway.reset()


def _fake(behaviour: dict[str, object], calls: list[str]):
    def call(self, p, messages, client):  # noqa: ANN001
        calls.append(p.id)
        b = behaviour[p.id]
        if isinstance(b, Exception):
            raise b
        return b
    return call


def test_no_keys_falls_back_to_rule_based(user):
    r = user.post("/ai/strategy-draft", json={"prompt": "Buy RELIANCE when RSI 14 crosses above 30"})
    assert r.status_code == 200
    assert r.json()["engine"] == "rule-based"
    assert r.json()["llm_used"] is False


def test_priority_and_failover_on_quota(user, monkeypatch):
    import json
    for k in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(k, "test")
    calls: list[str] = []
    ok = json.dumps({"dsl": EMA_DSL, "needs_input": [], "assumptions": []})
    monkeypatch.setattr(gw.LLMGateway, "_call", _fake(
        {"gemini": ProviderError("quota", exhausted=True), "groq": ok, "openrouter": ok}, calls))
    r = user.post("/ai/strategy-draft", json={"prompt": "EMA 9/21 crossover on RELIANCE 15m"}).json()
    assert r["engine"] == "llm:groq" and r["llm_used"] is True
    assert calls == ["gemini", "groq"]
    # Gemini is now cooling down: the next request goes straight to Groq.
    calls.clear()
    user.post("/ai/strategy-draft", json={"prompt": "EMA 9/21 crossover on RELIANCE 15m"})
    assert calls == ["groq"]
    status = {p["id"]: p for p in user.get("/ai/providers").json()["chain"]}
    assert status["gemini"]["state"] == "cooldown"
    assert status["groq"]["state"] == "ready"


def test_invalid_llm_output_uses_rule_based(user, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setattr(gw.LLMGateway, "_call", _fake({"gemini": '{"dsl": {"name": "x"}}'}, []))
    monkeypatch.setenv("LLM_PRIORITY", "gemini")
    r = user.post("/ai/strategy-draft", json={"prompt": "Buy TCS when close above SMA 200"}).json()
    assert r["engine"] == "rule-based"


def test_all_exhausted_uses_rule_based(user, monkeypatch):
    for k in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(k, "test")
    err = ProviderError("quota", exhausted=True)
    monkeypatch.setattr(gw.LLMGateway, "_call", _fake({"gemini": err, "groq": err, "openrouter": err}, []))
    r = user.post("/ai/strategy-draft", json={"prompt": "Buy INFY daily when RSI 14 below 30"}).json()
    assert r["engine"] == "rule-based"


def test_providers_endpoint_never_leaks_keys(user, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "super-secret-value")
    body = user.get("/ai/providers").text
    assert "super-secret-value" not in body
