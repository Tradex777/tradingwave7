"use client";
import { Lock, PlugZap, ShieldCheck } from "lucide-react";
import { api, type BrokerManifest } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { Badge, Empty, ErrorBox, PageHeader, Skeleton } from "@/components/ui";

const nameOf = (b: BrokerManifest) => b.name || b.key || b.id || "Broker";
const capList = (b: BrokerManifest): string[] => {
  if (Array.isArray(b.capabilities)) return b.capabilities.map(String);
  if (b.capabilities && typeof b.capabilities === "object") {
    return Object.entries(b.capabilities).filter(([, v]) => v !== false && v !== null && v !== undefined)
      .map(([k, v]) => (Array.isArray(v) ? `${k}: ${v.join(", ")}` : typeof v === "boolean" ? k : `${k}: ${String(v)}`));
  }
  return [];
};

export default function BrokersPage() {
  const { data, error, loading, reload } = useAsync(() => api.brokers());
  return (
    <>
      <PageHeader eyebrow="Execution" title="Brokers" subtitle="Adapter capability manifests for supported Indian brokers." />
      <div className="glass mb-6 flex flex-col gap-4 p-5 md:flex-row md:items-center">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-warn/40 bg-warn/10 text-warn"><Lock size={20} /></div>
        <div className="flex-1">
          <h2 className="font-semibold">Live trading locked — regulatory gate</h2>
          <p className="mt-1 text-sm text-muted">Broker connections are disabled until legal and compliance review (SEBI retail algo framework, exchange algo registration, broker empanelment) is complete. Paper trading remains fully available.</p>
        </div>
        <Badge tone="warn"><ShieldCheck size={11} /> Compliance pending</Badge>
      </div>
      {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-52 rounded-2xl" />)}</div>
        : error ? <ErrorBox message={error} onRetry={reload} />
        : !data?.length ? <Empty icon={<PlugZap size={18} />} title="No broker manifests returned" />
        : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((b) => {
              const caps = capList(b);
              return (
                <li key={nameOf(b)} className="panel flex flex-col p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-raised text-sm font-semibold">{nameOf(b).slice(0, 2).toUpperCase()}</div>
                      <div><div className="font-semibold capitalize">{nameOf(b)}</div><div className="text-xs text-subtle">{b.segments?.join(" · ") ?? "Indian broker"}</div></div>
                    </div>
                    <Badge tone={b.live_enabled ? "up" : "warn"}>{b.live_enabled ? "Live enabled" : "Locked"}</Badge>
                  </div>
                  {caps.length > 0 && (
                    <ul className="mt-4 flex flex-wrap gap-1.5">{caps.slice(0, 10).map((c) => <li key={c} className="chip">{c}</li>)}</ul>
                  )}
                  {b.notes && <p className="mt-3 text-xs text-muted">{b.notes}</p>}
                  <div className="mt-auto pt-5">
                    <button className="btn-ghost w-full" disabled aria-disabled="true" title="Live trading disabled pending regulatory gate">
                      <Lock size={14} /> Connect — disabled
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </>
  );
}
