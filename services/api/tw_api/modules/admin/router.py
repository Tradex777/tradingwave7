"""Platform admin (role=admin only). Uses a tenancy-bypassing session by design;
every admin read is itself audited."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ...core.deps import ADMIN, Ctx, get_privileged_session, require
from ..audit.models import AuditLog
from ..backtest.models import BacktestRun
from ..identity.models import Org, OrgMember, User
from ..paper.models import PaperAccount, PaperDeployment
from ..strategy.models import Strategy

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users")
def users(ctx: Ctx = Depends(require(ADMIN)), db: Session = Depends(get_privileged_session)) -> list[dict[str, Any]]:
    rows = db.execute(
        select(User, OrgMember.role, Org.name)
        .join(OrgMember, (OrgMember.user_id == User.id) & (OrgMember.org_id == User.default_org_id))
        .join(Org, Org.id == User.default_org_id)
        .order_by(User.created_at)
    ).all()
    ctx.audit("admin.users_list")
    ctx.db.commit()
    return [
        {
            "id": str(u.id), "email": u.email, "full_name": u.full_name, "mfa_enrolled": u.mfa_enrolled,
            "org_id": str(u.default_org_id), "org_name": org_name, "role": "admin" if u.is_platform_admin else role,
            "is_active": u.is_active, "created_at": u.created_at.isoformat(),
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        }
        for u, role, org_name in rows
    ]


@router.get("/stats")
def stats(ctx: Ctx = Depends(require(ADMIN)), db: Session = Depends(get_privileged_session)) -> dict[str, Any]:
    def count(model: Any, *where: Any) -> int:
        return int(db.execute(select(func.count()).select_from(model).where(*where)).scalar_one())

    return {
        "users": count(User),
        "orgs": count(Org),
        "mfa_enrolled_users": count(User, User.mfa_enrolled.is_(True)),
        "strategies": count(Strategy, Strategy.archived_at.is_(None)),
        "backtests": count(BacktestRun),
        "backtests_failed": count(BacktestRun, BacktestRun.status == "failed"),
        "paper_accounts": count(PaperAccount),
        "paper_deployments_running": count(PaperDeployment, PaperDeployment.status == "running"),
        "audit_events": count(AuditLog),
        "live_trading_enabled": "false",
        "market_data": "synthetic",
    }
