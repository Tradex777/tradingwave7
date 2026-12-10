"""broker-gateway / execution front-door. Live trading is hard-disabled.

``GET /brokers`` lists capability manifests (all ``live_enabled: false``).
Every ``/live/*`` call returns 403 and is written to the audit log. There is
no code path from this API to a broker order endpoint.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from wave_core.brokers import list_manifests

from ...core.deps import Ctx, client_ip, get_session, optional_ctx
from ..audit.service import append

router = APIRouter(tags=["brokers", "live"])
LIVE_DISABLED = "Live trading disabled pending regulatory gate"


@router.get("/brokers")
def brokers() -> list[dict[str, Any]]:
    return list_manifests()


@router.api_route("/live", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
@router.api_route("/live/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                  summary="Live trading (disabled: always 403)",
                  responses={403: {"description": LIVE_DISABLED}})
def live_gate(request: Request, path: str = "", ctx: Ctx | None = Depends(optional_ctx), db=Depends(get_session)) -> JSONResponse:  # type: ignore[no-untyped-def]
    session = ctx.db if ctx else db
    append(
        session, "live.blocked",
        actor=str(ctx.user_id) if ctx else "anonymous",
        actor_email=ctx.email if ctx else None,
        org_id=ctx.org_id if ctx else None,
        entity="live", entity_id=path or None,
        data={"method": request.method, "path": f"/live/{path}".rstrip("/")},
        ip=client_ip(request),
    )
    session.commit()
    return JSONResponse({"detail": LIVE_DISABLED}, status_code=403)
