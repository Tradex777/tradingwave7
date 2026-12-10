"""WaveAI LLM gateway: free-tier providers tried in priority order, with automatic failover.

Every provider speaks the OpenAI-compatible ``/chat/completions`` protocol, so one client covers all of them.
A provider is skipped when it has no API key, and put on cooldown when it answers 429 / quota exhausted /
5xx / timeout / unparseable output. When every LLM is exhausted the caller falls back to the deterministic
rule-based parser, so drafting never goes down.

Configuration (environment):
  LLM_PRIORITY        comma list of provider ids, highest first (default: gemini,groq,openrouter,cerebras,mistral,github)
  <ID>_API_KEY        key for each provider (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY,
                      MISTRAL_API_KEY, GITHUB_MODELS_TOKEN)
  <ID>_MODEL          optional model override per provider (e.g. GROQ_MODEL=llama-3.1-8b-instant)
  LLM_TIMEOUT_SECONDS request timeout per provider (default 20)
  LLM_COOLDOWN_SECONDS cooldown after a quota/rate-limit hit (default 900; a Retry-After header wins when larger)

Safety: the gateway only returns text. It has no tools and no access to orders, brokers or risk limits.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from dataclasses import dataclass, field
from typing import Any

import httpx

log = logging.getLogger("tw_api.ai")


@dataclass(frozen=True)
class Provider:
    id: str
    label: str
    base_url: str
    key_env: str
    default_model: str
    extra_headers: dict[str, str] = field(default_factory=dict)

    @property
    def api_key(self) -> str | None:
        return os.environ.get(self.key_env) or None

    @property
    def model(self) -> str:
        return os.environ.get(f"{self.id.upper()}_MODEL") or self.default_model


PROVIDERS: dict[str, Provider] = {
    p.id: p
    for p in (
        Provider("gemini", "Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY",
                 "gemini-2.5-flash"),
        Provider("groq", "Groq", "https://api.groq.com/openai/v1", "GROQ_API_KEY", "llama-3.3-70b-versatile"),
        Provider("openrouter", "OpenRouter (free models)", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY",
                 "meta-llama/llama-3.3-70b-instruct:free",
                 {"HTTP-Referer": "https://tradex777.github.io/tradingwave7/", "X-Title": "TradingWave"}),
        Provider("cerebras", "Cerebras", "https://api.cerebras.ai/v1", "CEREBRAS_API_KEY", "llama-3.3-70b"),
        Provider("mistral", "Mistral", "https://api.mistral.ai/v1", "MISTRAL_API_KEY", "mistral-small-latest"),
        Provider("github", "GitHub Models", "https://models.github.ai/inference", "GITHUB_MODELS_TOKEN",
                 "openai/gpt-4o-mini"),
    )
}
DEFAULT_PRIORITY = "gemini,groq,openrouter,cerebras,mistral,github"


class ProviderError(Exception):
    def __init__(self, msg: str, *, exhausted: bool = False, retry_after: float | None = None) -> None:
        super().__init__(msg)
        self.exhausted = exhausted
        self.retry_after = retry_after


@dataclass
class _Health:
    cooldown_until: float = 0.0
    last_error: str | None = None
    successes: int = 0
    failures: int = 0
    last_used: float | None = None


class LLMGateway:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._health: dict[str, _Health] = {pid: _Health() for pid in PROVIDERS}

    # -------------------------------------------------------------- config
    @staticmethod
    def priority() -> list[Provider]:
        ids = [x.strip().lower() for x in os.environ.get("LLM_PRIORITY", DEFAULT_PRIORITY).split(",") if x.strip()]
        return [PROVIDERS[i] for i in ids if i in PROVIDERS]

    @staticmethod
    def _timeout() -> float:
        return float(os.environ.get("LLM_TIMEOUT_SECONDS", "20"))

    @staticmethod
    def _cooldown() -> float:
        return float(os.environ.get("LLM_COOLDOWN_SECONDS", "900"))

    # -------------------------------------------------------------- status
    def status(self) -> list[dict[str, Any]]:
        now = time.time()
        out = []
        for rank, p in enumerate(self.priority(), start=1):
            h = self._health[p.id]
            cooling = h.cooldown_until > now
            out.append({
                "rank": rank, "id": p.id, "label": p.label, "model": p.model,
                "configured": p.api_key is not None,
                "state": "no_key" if p.api_key is None else ("cooldown" if cooling else "ready"),
                "cooldown_seconds_left": int(h.cooldown_until - now) if cooling else 0,
                "successes": h.successes, "failures": h.failures, "last_error": h.last_error,
            })
        return out

    def reset(self) -> None:
        with self._lock:
            self._health = {pid: _Health() for pid in PROVIDERS}

    # -------------------------------------------------------------- calls
    def _call(self, p: Provider, messages: list[dict[str, str]], client: httpx.Client) -> str:
        headers = {"Authorization": f"Bearer {p.api_key}", "Content-Type": "application/json", **p.extra_headers}
        body = {"model": p.model, "messages": messages, "temperature": 0.1,
                "response_format": {"type": "json_object"}}
        try:
            r = client.post(f"{p.base_url}/chat/completions", headers=headers, json=body, timeout=self._timeout())
        except httpx.TimeoutException as exc:
            raise ProviderError("timeout") from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"network: {type(exc).__name__}") from exc
        if r.status_code == 429 or r.status_code == 402:
            ra = r.headers.get("retry-after")
            raise ProviderError(f"quota/rate limit ({r.status_code})", exhausted=True,
                                retry_after=float(ra) if ra and ra.replace(".", "", 1).isdigit() else None)
        if r.status_code in (401, 403):
            raise ProviderError(f"auth rejected ({r.status_code})", exhausted=True, retry_after=3600)
        if r.status_code >= 500:
            raise ProviderError(f"server error ({r.status_code})")
        if r.status_code >= 400:
            text = r.text[:300].lower()
            quota = any(w in text for w in ("quota", "exhaust", "rate limit", "limit reached", "credits"))
            raise ProviderError(f"http {r.status_code}", exhausted=quota)
        try:
            return r.json()["choices"][0]["message"]["content"] or ""
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise ProviderError("malformed response") from exc

    def complete_json(self, system: str, user: str, *, client: httpx.Client | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
        """Return (parsed JSON, trace). Raises ``AllProvidersExhausted`` when no provider answered usefully."""
        messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
        attempts: list[dict[str, Any]] = []
        own = client is None
        client = client or httpx.Client()
        try:
            for p in self.priority():
                h = self._health[p.id]
                if p.api_key is None:
                    attempts.append({"provider": p.id, "skipped": "no_key"})
                    continue
                if h.cooldown_until > time.time():
                    attempts.append({"provider": p.id, "skipped": "cooldown"})
                    continue
                t0 = time.perf_counter()
                try:
                    raw = self._call(p, messages, client)
                    data = _parse_json(raw)
                except ProviderError as exc:
                    self._fail(p, exc)
                    attempts.append({"provider": p.id, "error": str(exc), "ms": int((time.perf_counter() - t0) * 1000)})
                    continue
                with self._lock:
                    h.successes += 1
                    h.last_used = time.time()
                    h.last_error = None
                attempts.append({"provider": p.id, "ok": True, "ms": int((time.perf_counter() - t0) * 1000)})
                return data, {"provider": p.id, "label": p.label, "model": p.model, "attempts": attempts}
        finally:
            if own:
                client.close()
        raise AllProvidersExhausted(attempts)

    def _fail(self, p: Provider, exc: ProviderError) -> None:
        with self._lock:
            h = self._health[p.id]
            h.failures += 1
            h.last_error = str(exc)
            # Quota/auth: long cooldown. Transient (5xx, timeout, bad output): short cooldown so the next request moves on.
            wait = max(self._cooldown(), exc.retry_after or 0) if exc.exhausted else 60.0
            h.cooldown_until = time.time() + wait
        log.warning("LLM provider %s failed (%s); cooling down", p.id, exc)


class AllProvidersExhausted(Exception):
    def __init__(self, attempts: list[dict[str, Any]]) -> None:
        super().__init__("all LLM providers unavailable")
        self.attempts = attempts


def _parse_json(raw: str) -> dict[str, Any]:
    s = raw.strip()
    if s.startswith("```"):
        s = s.strip("`")
        s = s[s.find("{"):]
    start, end = s.find("{"), s.rfind("}")
    if start < 0 or end <= start:
        raise ProviderError("no JSON in output")
    try:
        data = json.loads(s[start:end + 1])
    except json.JSONDecodeError as exc:
        raise ProviderError("invalid JSON in output") from exc
    if not isinstance(data, dict):
        raise ProviderError("JSON is not an object")
    return data


gateway = LLMGateway()
