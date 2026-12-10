"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, Bot, Save, User } from "lucide-react";
import { api, errMsg, type AiDraft } from "@/lib/api";
import { PageHeader } from "@/components/ui";
import { EngineBadge, ProviderChain } from "@/components/ProviderChain";

type Msg = { role: "user" | "ai"; text: string; draft?: AiDraft; error?: boolean };
const starters = [
  "Buy NIFTY futures on 15m when EMA 20 crosses above EMA 50 with 1% stop loss",
  "Mean reversion on HDFCBANK: buy when RSI 14 below 30, exit above 55",
  "Breakout: buy when close is above the 20-day high, trailing stop 2%",
];

export default function WaveAIPage() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Record<number, string>>({});
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]); setInput(""); setBusy(true);
    try {
      const d = await api.ai.draft(text);
      setMsgs((m) => [...m, { role: "ai", text: d.preview, draft: d }]);
    } catch (e) { setMsgs((m) => [...m, { role: "ai", text: errMsg(e), error: true }]); } finally { setBusy(false); }
  };
  const save = async (i: number, d: AiDraft) => {
    try { const s = await api.strategies.create({ name: d.dsl.name || "WaveAI draft", tags: ["waveai"], dsl: d.dsl }); setSaved((x) => ({ ...x, [i]: s.id })); }
    catch (e) { setMsgs((m) => [...m, { role: "ai", text: `Couldn't save: ${errMsg(e)}`, error: true }]); }
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col">
      <PageHeader eyebrow="Assistant" title="WaveAI" subtitle="Turns plain-English trading ideas into strategy rules you can review, backtest and paper trade." />
      <div role="note" className="mb-4 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-xs">
        <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />
        <span><strong>Not investment advice.</strong> WaveAI drafts rules from your description only. It doesn&apos;t recommend securities, predict prices or place orders.</span>
      </div>
      <ProviderChain refreshKey={msgs.length} />
      <div className="panel flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-5" aria-live="polite" aria-busy={busy}>
          {msgs.length === 0 && (
            <div className="mx-auto max-w-xl py-10 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-accent/25 to-accent2/25 text-accent"><Bot size={22} /></div>
              <h2 className="mt-4 text-lg font-semibold">Describe a strategy idea</h2>
              <p className="mt-1 text-sm text-muted">Mention the instrument, timeframe, entry and exit rules, and risk limits.</p>
              <div className="mt-6 space-y-2">{starters.map((s) => <button key={s} onClick={() => send(s)} className="block w-full rounded-xl border border-line px-4 py-3 text-left text-sm text-muted transition hover:border-accent/50 hover:text-fg">{s}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.role === "user" ? "bg-raised" : "bg-accent/15 text-accent"}`} aria-hidden>{m.role === "user" ? <User size={14} /> : <Bot size={14} />}</div>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed md:max-w-[70%] ${m.role === "user" ? "bg-accent/10" : m.error ? "border border-down/40 bg-down/5 text-down" : "border border-line bg-raised/40"}`}>
                <span className="sr-only">{m.role === "user" ? "You said:" : "WaveAI:"}</span>
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.draft?.needs_input?.length ? (
                  <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-xs">
                    <div className="font-semibold text-warn">To complete this strategy, tell me:</div>
                    <ul className="mt-1 list-disc pl-4">{m.draft.needs_input.map((n) => <li key={n}>{n}</li>)}</ul>
                  </div>
                ) : null}
                {m.draft && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <EngineBadge engine={m.draft.engine} provider={m.draft.provider} model={m.draft.model} />
                    {saved[i] ? <Link href={`/app/strategies/edit?id=${encodeURIComponent(saved[i])}`} className="btn-ghost h-8 px-2.5 text-xs">Open in builder</Link>
                      : <button onClick={() => save(i, m.draft!)} className="btn-primary h-8 px-2.5 text-xs"><Save size={12} /> Save as strategy</button>}
                    <details className="w-full">
                      <summary className="cursor-pointer text-xs text-muted">DSL JSON</summary>
                      <pre className="num mt-2 max-h-56 overflow-auto rounded-lg bg-bg/60 p-2 text-[11px]">{JSON.stringify(m.draft.dsl, null, 2)}</pre>
                    </details>
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 pl-11 text-xs text-muted" role="status"><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:120ms]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:240ms]" /> Drafting…</div>}
          <div ref={end} />
        </div>
        <form className="flex items-end gap-2 border-t border-line/60 p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <label htmlFor="wa-in" className="sr-only">Message WaveAI</label>
          <textarea id="wa-in" rows={1} className="input max-h-40 min-h-[42px] flex-1 resize-none" placeholder="Describe your strategy…" value={input}
            onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
          <button className="btn-primary h-[42px] w-[42px] !p-0" disabled={busy || !input.trim()} aria-label="Send"><ArrowUp size={16} /></button>
        </form>
      </div>
    </div>
  );
}
