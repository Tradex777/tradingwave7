/* TradingWave API client — typed against /workspace CONTRACT.md (v1). */

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");

/* ----------------------------- Models ----------------------------- */
export type Role = "user" | "admin" | string;
export interface User {
  id: string;
  email: string;
  full_name: string;
  mfa_enrolled: boolean;
  org_id?: string | null;
  role: Role;
}
export interface AuthOk { access_token: string; user: User }
export interface MfaChallenge { mfa_required: true; mfa_token: string }
export type LoginResult = AuthOk | MfaChallenge;

export type Op = ">" | "<" | ">=" | "<=" | "crosses_above" | "crosses_below";
export type PriceField = "close" | "open" | "high" | "low";
export type Operand =
  | { ind: string; params: Record<string, number | string>; output?: string }
  | { value: number }
  | { price: PriceField };
export interface Condition { left: Operand; op: Op; right: Operand }
export interface ConditionGroup { side?: "long" | "short"; logic: "AND" | "OR"; conditions: Condition[] }
export interface PartialBooking { at_pct: number; qty_pct: number }
export interface StrategyDSL {
  schema_version: "1.0";
  name: string;
  timeframe: string;
  instruments: string[];
  entry: ConditionGroup & { side: "long" | "short" };
  exit: ConditionGroup;
  risk: {
    stop_loss_pct: number | null;
    target_pct: number | null;
    trailing_sl_pct: number | null;
    partial_booking: PartialBooking[];
  };
  sizing: { mode: "pct_capital" | "fixed_qty" | "fixed_amount"; value: number };
  session: { start: string; end: string; square_off: string };
}
export interface Strategy {
  id: string;
  name: string;
  folder?: string | null;
  tags: string[];
  latest_version: number;
  dsl: StrategyDSL;
  created_at: string;
  updated_at: string;
}
export interface StrategyVersion { version: number; dsl: StrategyDSL; created_at: string; [k: string]: unknown }
export interface ValidateResult { valid: boolean; errors: (string | { loc?: unknown; msg?: string })[]; preview: string }
export interface AiDraft { dsl: StrategyDSL; preview: string; needs_input: string[]; assumptions?: string[]; engine?: string; llm_used?: boolean; provider?: string | null; model?: string | null }
export interface AiProvider { rank: number; id: string; label: string; model: string; configured: boolean; state: "ready" | "cooldown" | "no_key"; cooldown_seconds_left: number; successes: number; failures: number; last_error: string | null }
export interface AiProviders { chain: AiProvider[]; fallback: string; active: string }
export interface IndicatorParam { name: string; type: string; default: number | string }
export interface Indicator { name: string; label: string; params: IndicatorParam[]; outputs: string[] }
export interface Instrument { symbol: string; exchange: string; segment: string; lot_size: number; tick_size: number }
export interface Bar { ts: string | number; o: number; h: number; l: number; c: number; v: number }
export type ChargesModel = "india_equity_intraday" | "india_equity_delivery" | "india_fno_futures";
export interface BacktestRequest {
  strategy_id: string; symbol: string; timeframe: string; start: string; end: string;
  capital: number; slippage_bps: number; charges_model: ChargesModel;
}
export interface BacktestMetrics {
  net_pnl: number; cagr: number; max_drawdown: number; sharpe: number; sortino: number;
  win_rate: number; profit_factor: number; expectancy: number; trades: number; total_charges: number;
}
export interface Trade {
  entry_ts: string; exit_ts: string; side: string; qty: number; entry: number; exit: number;
  pnl: number; charges: number; reason: string;
}
export interface Backtest {
  id: string;
  status: "queued" | "running" | "completed" | "done" | "failed" | string;
  strategy_id?: string;
  symbol?: string;
  timeframe?: string;
  created_at?: string;
  metrics?: BacktestMetrics | null;
  equity_curve?: { ts: string; equity: number }[];
  drawdown?: { ts: string; dd: number }[];
  trades?: Trade[];
  result_hash?: string | null;
  synthetic?: boolean;
  error?: string | null;
}
export interface PaperAccount { id: string; name: string; virtual_capital: number; cash?: number; equity?: number; created_at?: string }
export interface Deployment {
  id: string; account_id: string; strategy_id: string; symbol: string; timeframe: string;
  status: string; created_at?: string; cursor?: string | number | null;
}
export interface PaperOrder { id: string; symbol: string; side: string; qty: number; price?: number; status: string; ts?: string; created_at?: string; [k: string]: unknown }
export interface PaperPosition { symbol: string; qty: number; avg_price: number; ltp?: number; unrealized_pnl?: number; [k: string]: unknown }
export interface PaperPnl { realized: number; unrealized: number; total?: number; equity?: number; [k: string]: unknown }
export interface BrokerManifest {
  id?: string; name: string; key?: string; live_enabled: boolean;
  capabilities?: Record<string, unknown> | string[]; segments?: string[]; notes?: string; [k: string]: unknown;
}
export interface AuditEntry { id: string | number; ts?: string; created_at?: string; actor?: string; action: string; target?: string; hash?: string; [k: string]: unknown }
export interface AdminStats { [k: string]: number | string }

/* ----------------------------- Errors ----------------------------- */
export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message); }
}
export class ApiUnreachableError extends Error {
  constructor() { super(`TradingWave API is unreachable at ${API_URL}`); }
}

/* --------------------------- Health signal ------------------------- */
type Listener = (down: boolean) => void;
const listeners = new Set<Listener>();
let apiDown = false;
export function onApiStatus(fn: Listener) { listeners.add(fn); fn(apiDown); return () => { listeners.delete(fn); }; }
function setApiDown(v: boolean) { if (v !== apiDown) { apiDown = v; listeners.forEach((l) => l(v)); } }

/* ----------------------------- Token ------------------------------ */
const TOKEN_KEY = "tw.token";
let memToken: string | null = null;
export const tokenStore = {
  get(): string | null {
    if (memToken) return memToken;
    if (typeof window === "undefined") return null;
    try { memToken = window.localStorage.getItem(TOKEN_KEY); } catch { /* storage blocked */ }
    return memToken;
  },
  set(t: string | null) {
    memToken = t;
    if (typeof window === "undefined") return;
    try { if (t) window.localStorage.setItem(TOKEN_KEY, t); else window.localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

/* ----------------------------- Core ------------------------------- */
function detailToMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) return d.map((x) => (x && typeof x === "object" && "msg" in x ? String((x as { msg: unknown }).msg) : String(x))).join("; ");
  }
  return fallback;
}

export async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let body = init.body;
  if (init.json !== undefined) { headers.set("Content-Type", "application/json"); body = JSON.stringify(init.json); }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers, body });
  } catch {
    setApiDown(true);
    throw new ApiUnreachableError();
  }
  setApiDown(res.status >= 502 && res.status <= 504);
  const text = await res.text();
  let data: unknown = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") {
      tokenStore.set(null);
      window.dispatchEvent(new Event("tw:unauthorized"));
    }
    throw new ApiError(res.status, detailToMessage(data, `Request failed (${res.status})`), data);
  }
  return data as T;
}

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

/* Some endpoints may return either a bare list or {items:[...]}. Normalise. */
function list<T>(x: unknown): T[] {
  if (Array.isArray(x)) return x as T[];
  if (x && typeof x === "object") {
    for (const k of ["items", "results", "data", "brokers", "users", "entries"]) {
      const v = (x as Record<string, unknown>)[k];
      if (Array.isArray(v)) return v as T[];
    }
  }
  return [];
}

/* ----------------------------- Endpoints -------------------------- */
export const api = {
  health: () => request<{ status?: string; [k: string]: unknown }>("/health"),

  auth: {
    signup: (b: { email: string; password: string; full_name: string }) => request<AuthOk>("/auth/signup", { method: "POST", json: b }),
    login: (b: { email: string; password: string }) => request<LoginResult>("/auth/login", { method: "POST", json: b }),
    mfaVerify: (b: { mfa_token: string; code: string }) => request<AuthOk>("/auth/mfa/verify", { method: "POST", json: b }),
    mfaSetup: () => request<{ secret: string; otpauth_uri: string }>("/auth/mfa/setup", { method: "POST" }),
    mfaEnable: (code: string) => request<unknown>("/auth/mfa/enable", { method: "POST", json: { code } }),
    me: () => request<User>("/auth/me"),
  },

  strategies: {
    list: async () => list<Strategy>(await request<unknown>("/strategies")),
    get: (id: string) => request<Strategy>(`/strategies/${encodeURIComponent(id)}`),
    create: (b: { name: string; folder?: string | null; tags?: string[]; dsl: StrategyDSL }) => request<Strategy>("/strategies", { method: "POST", json: b }),
    update: (id: string, b: { name?: string; folder?: string | null; tags?: string[]; dsl?: StrategyDSL }) =>
      request<Strategy>(`/strategies/${encodeURIComponent(id)}`, { method: "PUT", json: b }),
    remove: (id: string) => request<unknown>(`/strategies/${encodeURIComponent(id)}`, { method: "DELETE" }),
    duplicate: (id: string) => request<Strategy>(`/strategies/${encodeURIComponent(id)}/duplicate`, { method: "POST" }),
    versions: async (id: string) => list<StrategyVersion>(await request<unknown>(`/strategies/${encodeURIComponent(id)}/versions`)),
    validate: (dsl: unknown) => request<ValidateResult>("/strategies/validate", { method: "POST", json: { dsl } }),
  },

  ai: {
    draft: (prompt: string) => request<AiDraft>("/ai/strategy-draft", { method: "POST", json: { prompt } }),
    providers: () => request<AiProviders>("/ai/providers"),
  },

  indicators: async () => list<Indicator>(await request<unknown>("/indicators")),
  instruments: async (q: string) => list<Instrument>(await request<unknown>(`/instruments${qs({ q })}`)),
  bars: async (p: { symbol: string; timeframe?: string; start?: string; end?: string }) => {
    const raw = await request<unknown>(`/bars${qs(p)}`);
    const synthetic = !!(raw && typeof raw === "object" && !Array.isArray(raw) && (raw as { synthetic?: boolean }).synthetic);
    const bars = Array.isArray(raw) ? (raw as Bar[]) : list<Bar>(raw).length ? list<Bar>(raw) : ((raw as { bars?: Bar[] })?.bars ?? []);
    return { bars, synthetic: synthetic || (Array.isArray(raw) && (raw as Array<Bar & { synthetic?: boolean }>)[0]?.synthetic === true) };
  },

  backtests: {
    create: (b: BacktestRequest) => request<{ id: string; status: string }>("/backtests", { method: "POST", json: b }),
    get: (id: string) => request<Backtest>(`/backtests/${encodeURIComponent(id)}`),
    list: async (strategy_id?: string) => list<Backtest>(await request<unknown>(`/backtests${qs({ strategy_id })}`)),
  },

  paper: {
    accounts: async () => list<PaperAccount>(await request<unknown>("/paper/accounts")),
    createAccount: (b: { name: string; virtual_capital: number }) => request<PaperAccount>("/paper/accounts", { method: "POST", json: b }),
    resetAccount: (id: string) => request<unknown>(`/paper/accounts/${encodeURIComponent(id)}/reset`, { method: "POST" }),
    deployments: async () => list<Deployment>(await request<unknown>("/paper/deployments")),
    deploy: (b: { account_id: string; strategy_id: string; symbol: string; timeframe: string }) =>
      request<Deployment>("/paper/deployments", { method: "POST", json: b }),
    stop: (id: string) => request<unknown>(`/paper/deployments/${encodeURIComponent(id)}/stop`, { method: "POST" }),
    step: (id: string) => request<unknown>(`/paper/deployments/${encodeURIComponent(id)}/step`, { method: "POST" }),
    orders: async (id: string) => list<PaperOrder>(await request<unknown>(`/paper/accounts/${encodeURIComponent(id)}/orders`)),
    positions: async (id: string) => list<PaperPosition>(await request<unknown>(`/paper/accounts/${encodeURIComponent(id)}/positions`)),
    pnl: (id: string) => request<PaperPnl>(`/paper/accounts/${encodeURIComponent(id)}/pnl`),
  },

  brokers: async () => list<BrokerManifest>(await request<unknown>("/brokers")),

  audit: {
    list: async (limit = 100) => list<AuditEntry>(await request<unknown>(`/audit${qs({ limit })}`)),
    verify: () => request<{ ok: boolean; length: number }>("/audit/verify"),
  },

  admin: {
    users: async () => list<User & { created_at?: string }>(await request<unknown>("/admin/users")),
    stats: () => request<AdminStats>("/admin/stats"),
  },
};

export function errMsg(e: unknown): string {
  if (e instanceof ApiUnreachableError) return "API unreachable — start the backend or check NEXT_PUBLIC_API_URL.";
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

/* ----------------------------- DSL helpers ------------------------ */
export function emptyDsl(name = "Untitled strategy"): StrategyDSL {
  return {
    schema_version: "1.0",
    name,
    timeframe: "15m",
    instruments: ["NSE:RELIANCE"],
    entry: {
      side: "long", logic: "AND",
      conditions: [{ left: { ind: "ema", params: { period: 9 } }, op: "crosses_above", right: { ind: "ema", params: { period: 21 } } }],
    },
    exit: {
      logic: "OR",
      conditions: [{ left: { ind: "ema", params: { period: 9 } }, op: "crosses_below", right: { ind: "ema", params: { period: 21 } } }],
    },
    risk: { stop_loss_pct: 1.0, target_pct: 2.0, trailing_sl_pct: null, partial_booking: [] },
    sizing: { mode: "pct_capital", value: 10 },
    session: { start: "09:20", end: "15:10", square_off: "15:15" },
  };
}
