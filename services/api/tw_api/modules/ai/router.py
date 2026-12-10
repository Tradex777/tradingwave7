"""waveai-svc: strategy drafting through the multi-provider LLM gateway, with a rule-based fallback.

AI paths are read/draft only: a draft is never saved, deployed or traded without an explicit user action
through the normal strategy endpoints. Every LLM draft passes the same validator as hand-built strategies;
an LLM draft that fails validation is discarded in favour of the rule-based parser.
"""

from __future__ import annotations

import logging

from wave_core.instruments import INSTRUMENTS

import json
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from wave_core.indicators.registry import list_indicators
from wave_core.nl_parser import draft_strategy
from wave_core.validator import validate_dsl

from ...core.deps import ADMIN, READ, WRITE, Ctx, require
from .gateway import AllProvidersExhausted, gateway

router = APIRouter(prefix="/ai", tags=["ai"])

_EXAMPLE = {
    "schema_version": "1.0", "name": "EMA crossover", "timeframe": "15m", "instruments": ["NSE:RELIANCE"],
    "entry": {"side": "long", "logic": "AND", "conditions": [
        {"left": {"ind": "ema", "params": {"period": 9}}, "op": "crosses_above", "right": {"ind": "ema", "params": {"period": 21}}}]},
    "exit": {"logic": "OR", "conditions": [
        {"left": {"ind": "ema", "params": {"period": 9}}, "op": "crosses_below", "right": {"ind": "ema", "params": {"period": 21}}}]},
    "risk": {"stop_loss_pct": 1.0, "target_pct": 2.0, "trailing_sl_pct": None, "partial_booking": []},
    "sizing": {"mode": "pct_capital", "value": 10},
    "session": {"start": "09:20", "end": "15:10", "square_off": "15:15"},
}


def _system_prompt() -> str:
    try:
        inds = ", ".join(sorted(i["name"] if isinstance(i, dict) else str(i) for i in list_indicators()))
    except Exception:  # noqa: BLE001
        inds = "sma, ema, rsi, macd, bbands, atr, vwap, supertrend"
    return (
        "You convert a trader's plain-English idea into TradingWave Strategy DSL v1 JSON. Reply with ONE JSON object: "
        '{"dsl": <strategy>, "needs_input": [questions for anything the user did not specify and you could not safely default], '
        '"assumptions": [defaults you applied]}.\n'
        "Rules: operands are {\"ind\": name, \"params\": {...}, \"output\"?: name} or {\"value\": number} or {\"price\": \"close|open|high|low\"}; "
        "ops are >, <, >=, <=, crosses_above, crosses_below; logic is AND or OR; timeframes 1m,3m,5m,15m,30m,1h,1d; "
        f"instruments MUST be chosen from this list only: {', '.join(INSTRUMENTS)}; sizing.mode is pct_capital, fixed_qty or fixed_amount. "
        f"Available indicators: {inds}.\n"
        "Never promise returns, never give investment advice, never add live-trading or broker instructions.\n"
        f"Example: {json.dumps(_EXAMPLE)}"
    )


class DraftIn(BaseModel):
    prompt: str = Field(min_length=3, max_length=2000)


def _llm_draft(prompt: str) -> dict[str, Any] | None:
    try:
        return _llm_draft_inner(prompt)
    except Exception as exc:  # never let an LLM quirk break drafting; rule-based takes over
        logging.getLogger("tw_api.ai").exception("LLM draft failed")
        return {"_trace": {"attempts": [], "rejected": f"{type(exc).__name__}: {str(exc)[:160]}"}}


def _fix_instruments(dsl: dict[str, Any]) -> list[str]:
    """Map near-miss symbols (NSE:NIFTY-FUT, NIFTY, NSE:NIFTY) onto the instrument master; returns notes."""
    notes: list[str] = []
    out = []
    for sym in dsl.get("instruments") or []:
        s = str(sym).strip().upper()
        if s in INSTRUMENTS:
            out.append(s)
            continue
        base = s.split(":", 1)[-1]
        cands = [k for k in INSTRUMENTS if k.split(":", 1)[1] in (base, f"{base}-FUT", base.replace("50", "") + "-FUT")]
        if cands:
            out.append(cands[0])
            notes.append(f"Mapped {sym} to {cands[0]} from the instrument master")
        else:
            out.append(s)
    if out:
        dsl["instruments"] = out
    return notes


def _llm_draft_inner(prompt: str) -> dict[str, Any] | None:
    try:
        data, trace = gateway.complete_json(_system_prompt(), prompt)
    except AllProvidersExhausted as exc:
        return {"_trace": {"attempts": exc.attempts}}
    dsl = data.get("dsl") if isinstance(data.get("dsl"), dict) else data
    fixes = _fix_instruments(dsl) if isinstance(dsl, dict) else []
    v = validate_dsl(dsl)
    if not v.valid:
        trace["rejected"] = "failed validation: " + "; ".join(str(e) for e in v.errors[:3])
        return {"_trace": trace}
    needs = [str(x) for x in data.get("needs_input", []) if x][:10]
    return {
        "dsl": dsl,
        "preview": v.preview,
        "needs_input": needs,
        "assumptions": ([str(x) for x in data.get("assumptions", []) if x] + fixes)[:10],
        "valid": not needs,
        "errors": [],
        "_trace": trace,
    }


@router.post("/strategy-draft")
def strategy_draft(body: DraftIn, ctx: Ctx = Depends(require(WRITE))) -> dict[str, Any]:
    out = _llm_draft(body.prompt)
    trace = (out or {}).pop("_trace", {}) if out else {}
    if out and "dsl" in out:
        engine, llm_used = f"llm:{trace['provider']}", True
        result = out
    else:
        engine, llm_used = "rule-based", False
        result = draft_strategy(body.prompt).to_dict()
    ctx.audit("ai.strategy_draft", "ai", None, engine=engine, prompt_chars=len(body.prompt), valid=result["valid"],
              needs_input=len(result["needs_input"]),
              attempts=[{k: a[k] for k in ("provider", "ok", "error", "skipped") if k in a} for a in trace.get("attempts", [])])
    ctx.db.commit()
    return result | {
        "engine": engine,
        "llm_used": llm_used,
        "provider": trace.get("label") if llm_used else None,
        "model": trace.get("model") if llm_used else None,
        "llm_note": None if llm_used else (trace.get("rejected") or "; ".join(
            f"{a['provider']}: {a.get('error') or a.get('skipped')}" for a in trace.get("attempts", [])) or None),
    }


@router.get("/providers")
def providers(ctx: Ctx = Depends(require(READ))) -> dict[str, Any]:
    """Priority chain and live health of each LLM provider (no keys are ever returned)."""
    chain = gateway.status()
    return {"chain": chain, "fallback": "rule-based", "active": next((p["id"] for p in chain if p["state"] == "ready"), "rule-based")}


@router.post("/providers/reset")
def providers_reset(ctx: Ctx = Depends(require(ADMIN))) -> dict[str, Any]:
    gateway.reset()
    ctx.audit("ai.providers_reset", "ai", None)
    ctx.db.commit()
    return {"ok": True}
