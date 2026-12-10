# TradingWave

**Trade Smarter. Automate Better.**

TradingWave is a premium, AI-powered, multi-market algorithmic trading SaaS platform. Traders create strategies (visually, in natural language or in code), backtest them on historical data, rehearse them in paper trading, and deploy them live through supported broker accounts — subject to regulatory and broker permissions.

```
CREATE → BACKTEST → ANALYZE → PAPER TRADE → CONNECT BROKER → DEPLOY → MONITOR → OPTIMIZE
```

- **India first:** NSE Equity, NSE F&O (NFO), BSE, MCX, and permitted exchange-traded currency derivatives.
- **International-ready:** jurisdiction, currency, calendar, charges and eligibility are data-driven, so US/EU/Asian markets, permitted forex and crypto can be added per jurisdiction after legal review.
- **Engineered as distinct services:** strategy, backtest, paper, execution/OMS, market data, broker adapters, risk, WaveAI, billing, notifications, API gateway.
- **Secure, auditable, deterministic, risk-controlled** financial execution.

**Stack:** Next.js · React · TypeScript · Tailwind CSS · Python FastAPI · PostgreSQL + TimescaleDB · Redis · Kafka/Redpanda · async Python execution services (Rust where justified) · Docker/Kubernetes · Prometheus · Grafana · Sentry.

> ⚠️ **Live trading is not enabled.** Regulated live-trading services require professional legal and compliance review (SEBI retail algo framework, exchange procedures, RBI/FEMA, FIU-IND, DPDP) before launch. See [docs/05-compliance-matrix.md](docs/05-compliance-matrix.md).

---

## Phase status

| Phase | Name | Status |
|---|---|---|
| 0 | Blueprint (documentation) | Delivered — awaiting client approval |
| 1 | Foundation & Auth | **Working build**: sign-up/login, TOTP MFA, RBAC, org tenancy, hash-chained audit log, rate limiting |
| 2 | Market Data | **Working build on synthetic data**: instrument master, deterministic bars, indicator catalogue (real feed pending vendor/broker) |
| 3 | Strategy Builder | **Working build**: visual, natural-language (rule-based) and code builders → Strategy DSL v1, validator, versioning |
| 4 | Backtester & Analytics | **Working build**: deterministic engine, Indian charge models, slippage, full metrics |
| 5 | Paper Trading | **Working build**: virtual accounts, deployments, fills, P&L, reset — no broker egress |
| 6 | Broker Adapter (one Indian broker) | Planned |
| 7 | Live Execution (gated by legal review) | Planned |
| 8 | WaveAI | Planned |
| 9 | Strategy Marketplace (legal-gated) | Planned |
| 10 | Subscription & Billing | Planned |
| 11 | Admin (full) | Planned |
| 12 | Hardening & GA | Planned |

Each phase begins only after written client approval of the previous phase.

---

## Document index

### Phase 0 deliverables (in this repo)

| # | Document | What it covers |
|---|---|---|
| 01 | [Product Requirements (PRD)](docs/01-PRD.md) | Personas, 20 modules with user stories and acceptance criteria, MVP vs later scope, success metrics |
| 02 | [Software Requirements (SRS)](docs/02-SRS.md) | Numbered functional and non-functional requirements: latency, availability, determinism, auditability, security, safety |
| 03 | [System Architecture](docs/03-system-architecture.md) | Service catalogue, event flows, order state machine, kill switch, deployment topology (cloud and broker-hosted execution node) |
| 04 | [Data Model](docs/04-data-model.md) | ER diagram, key tables, TimescaleDB hypertables, data classification and retention |
| 05 | [Compliance Implementation Matrix](docs/05-compliance-matrix.md) | SEBI retail algo framework, NSE/BSE/MCX procedures, RBI/FEMA, FIU-IND, DPDP — each mapped to system controls, with sources and verification status |
| 06 | [Development Roadmap](docs/06-roadmap.md) | Phases 0–12 with deliverables, exit criteria and proposed Phase 1 scope |

### Planned deliverables (later phases)

| Deliverable | Planned phase |
|---|---|
| High-fidelity Figma designs | 1–3 |
| UI component library / design system | 1 (v0) → 3 |
| API documentation (OpenAPI 3.1, WebSocket, webhooks) | 1 (internal) → 12 (public) |
| Broker integration architecture (per-broker research pack) | 6 |
| Market data architecture | 2 |
| Execution engine design | 7 |
| Risk management specification | 7 |
| Security architecture | 1 → 12 |
| Testing and quality assurance plan | 1 |
| Deployment and DevOps documentation | 1 |
| Backup and disaster recovery plan | 12 |
| Technical documentation | ongoing |
| Source code and IP handover | per phase / GA |

---

## Repository layout

```
.
├── apps/web/            # Next.js 15 — public site, user dashboard (/app), admin (/admin)
├── services/api/        # FastAPI modular monolith (identity, strategy, backtest, paper, brokers, ai, audit, admin)
├── libs/wave-core/      # DSL, indicators, deterministic backtest/paper engines, charges, broker adapter SDK
├── docs/                # PRD, SRS, architecture, data model, compliance matrix, roadmap
├── docker-compose.yml   # local stack: Postgres/Timescale, Redis, API, web
├── render.yaml          # optional API deploy blueprint
└── .github/workflows/   # CI (tests, typecheck, lint, build) + GitHub Pages deploy
```

## Run locally

```bash
docker compose up --build
# web  → http://localhost:3000
# API  → http://localhost:8000/api/v1/docs
```

Without Docker:

```bash
pip install -e libs/wave-core -e "services/api[dev]"
cd services/api && uvicorn tw_api.asgi:app --reload      # :8000, SQLite dev DB
cd apps/web && npm ci && npm run dev                     # :3000
```

Tests: `pytest` in `libs/wave-core` (103) and `services/api` (15 end-to-end API tests).

## Live demo (GitHub Pages)

The web front end is published at **https://tradex777.github.io/tradingwave7/**. It is a static build: app pages need a running API, set through the repository variable `NEXT_PUBLIC_API_URL`; without one they show an "API unavailable" banner rather than fake data.

Diagrams are written in [Mermaid](https://mermaid.js.org/) and render directly on GitHub.

## License

Proprietary. Copyright © 2026 TradingWave. All rights reserved. See [LICENSE](LICENSE).

## WaveAI: free LLM failover chain

WaveAI drafts strategies through an LLM gateway (`services/api/tw_api/modules/ai/gateway.py`) that tries free-tier providers in priority order and switches automatically when one runs out of quota:

| Priority | Provider | Key env var | Default model (override with `<ID>_MODEL`) |
|---|---|---|---|
| 1 | Google Gemini | `GEMINI_API_KEY` | `gemini-2.5-flash` |
| 2 | Groq | `GROQ_API_KEY` | `llama-3.3-70b-versatile` |
| 3 | OpenRouter (free models) | `OPENROUTER_API_KEY` | `meta-llama/llama-3.3-70b-instruct:free` |
| 4 | Cerebras | `CEREBRAS_API_KEY` | `llama-3.3-70b` |
| 5 | Mistral | `MISTRAL_API_KEY` | `mistral-small-latest` |
| 6 | GitHub Models | `GITHUB_MODELS_TOKEN` | `openai/gpt-4o-mini` |
| 7 | Rule-based parser | — | always on, no key |

- Reorder or trim with `LLM_PRIORITY=groq,gemini,...`. Providers without a key are skipped.
- A 429/402/quota error puts a provider on cooldown (`LLM_COOLDOWN_SECONDS`, default 900, or longer if the provider sends `Retry-After`); timeouts and 5xx get a 60-second cooldown; the request moves straight to the next provider.
- Every LLM draft must pass the Strategy DSL validator; invalid output is discarded and the rule-based parser answers instead.
- `GET /api/v1/ai/providers` shows the live chain (never keys); the WaveAI page shows it too, and each draft is labelled with the provider and model that wrote it.
- The gateway has no tools: AI can't save, deploy, trade or change risk limits.
