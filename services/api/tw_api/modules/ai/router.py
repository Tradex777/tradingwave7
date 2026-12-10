"""waveai-svc (Phase-1 slice): rule-based strategy drafting. No LLM is called.

AI paths are read/draft only: a draft is never saved, deployed or traded
without an explicit user action through the normal strategy endpoints.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from wave_core.nl_parser import draft_strategy

from ...core.deps import WRITE, Ctx, require

router = APIRouter(prefix="/ai", tags=["ai"])


class DraftIn(BaseModel):
    prompt: str = Field(min_length=3, max_length=2000)


@router.post("/strategy-draft")
def strategy_draft(body: DraftIn, ctx: Ctx = Depends(require(WRITE))) -> dict[str, Any]:
    r = draft_strategy(body.prompt)
    ctx.audit("ai.strategy_draft", "ai", None, engine="rule-based", prompt_chars=len(body.prompt),
              valid=r.valid, needs_input=len(r.needs_input))
    ctx.db.commit()
    return r.to_dict() | {"engine": "rule-based", "llm_used": False}
