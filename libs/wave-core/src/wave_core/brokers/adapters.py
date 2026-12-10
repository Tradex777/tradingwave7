"""Real-broker adapters — deliberately disabled.

These classes exist so the registry, manifests and type-checking are in place
for Phase 6. Every method raises ``LiveTradingDisabled``: nothing here talks
to a broker, and nothing pretends to. Implementing an adapter means replacing
these bodies and passing the conformance suite against the broker's UAT.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, NoReturn

from .base import BrokerAdapter, BrokerOrder, BrokerPosition, Funds, LiveTradingDisabled, OrderRequest
from .manifests import MANIFESTS


class _DisabledAdapter(BrokerAdapter):
    code: str = ""

    def __init__(self) -> None:
        self.manifest = MANIFESTS[self.code]

    def _blocked(self) -> NoReturn:
        raise LiveTradingDisabled(
            f"{self.manifest.name}: adapter not implemented and live trading is disabled pending the regulatory gate"
        )

    def login_url(self, state: str) -> str:
        self._blocked()

    def exchange_token(self, request_token: str) -> dict[str, Any]:
        self._blocked()

    def instruments(self, exchange: str) -> list[dict[str, Any]]:
        self._blocked()

    def quote(self, symbol: str) -> dict[str, Any]:
        self._blocked()

    def place_order(self, req: OrderRequest) -> BrokerOrder:
        self._blocked()

    def modify_order(self, broker_order_id: str, *, qty: int | None = None,
                     limit_price: Decimal | None = None, trigger_price: Decimal | None = None) -> BrokerOrder:
        self._blocked()

    def cancel_order(self, broker_order_id: str) -> BrokerOrder:
        self._blocked()

    def order_book(self) -> list[BrokerOrder]:
        self._blocked()

    def trade_book(self) -> list[dict[str, Any]]:
        self._blocked()

    def positions(self) -> list[BrokerPosition]:
        self._blocked()

    def funds(self) -> Funds:
        self._blocked()

    def normalize_postback(self, payload: dict[str, Any]) -> dict[str, Any]:
        self._blocked()


class ZerodhaAdapter(_DisabledAdapter):
    code = "zerodha"


class UpstoxAdapter(_DisabledAdapter):
    code = "upstox"


class AngelOneAdapter(_DisabledAdapter):
    code = "angelone"


class DhanAdapter(_DisabledAdapter):
    code = "dhan"


class FyersAdapter(_DisabledAdapter):
    code = "fyers"


ADAPTERS: dict[str, type[BrokerAdapter]] = {
    "zerodha": ZerodhaAdapter,
    "upstox": UpstoxAdapter,
    "angelone": AngelOneAdapter,
    "dhan": DhanAdapter,
    "fyers": FyersAdapter,
}
