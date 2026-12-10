"use client";
import { useState } from "react";
import { ShieldCheck, ShieldX } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { dt } from "@/lib/format";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "@/components/ui";

export default function AdminAudit() {
  const [limit, setLimit] = useState(100);
  const log = useAsync(() => api.audit.list(limit), [limit]);
  const [verify, setVerify] = useState<{ ok: boolean; length: number } | null>(null);
  const [vErr, setVErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <PageHeader eyebrow="Admin" title="Audit log" subtitle="Append-only, hash-chained record of security and trading events."
        actions={<>
          <label className="flex items-center gap-2 text-xs text-muted">Show
            <select className="input h-9 w-24" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>{[50, 100, 250, 500].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <button className="btn-primary" disabled={busy} onClick={async () => { setBusy(true); setVErr(null); try { setVerify(await api.audit.verify()); } catch (e) { setVErr(errMsg(e)); } finally { setBusy(false); } }}>
            <ShieldCheck size={15} /> {busy ? "Verifying…" : "Verify chain"}
          </button>
        </>} />
      {verify && (
        <div role="status" className={`mb-4 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${verify.ok ? "border-up/40 bg-up/10" : "border-down/40 bg-down/10"}`}>
          {verify.ok ? <ShieldCheck size={16} className="text-up" /> : <ShieldX size={16} className="text-down" />}
          {verify.ok ? <>Chain intact — <span className="num">{verify.length}</span> entries verified.</> : <>Integrity check FAILED across <span className="num">{verify.length}</span> entries. Investigate immediately.</>}
        </div>
      )}
      {vErr && <div className="mb-4"><ErrorBox message={vErr} /></div>}
      <Card>
        {log.loading ? <Loading /> : log.error ? <ErrorBox message={log.error} onRetry={log.reload} /> : !log.data?.length ? <Empty title="No audit entries" /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="table-tw min-w-[760px]">
              <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Hash</th></tr></thead>
              <tbody>{log.data.map((a) => (
                <tr key={String(a.id)} className="text-xs">
                  <td className="num whitespace-nowrap text-muted">{dt(a.ts ?? a.created_at)}</td>
                  <td>{String(a.actor ?? a.actor_id ?? "—")}</td>
                  <td className="num font-medium">{a.action}</td>
                  <td className="text-muted">{String(a.target ?? a.target_id ?? "—")}</td>
                  <td className="num text-subtle" title={a.hash}>{a.hash ? `${a.hash.slice(0, 14)}…` : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
