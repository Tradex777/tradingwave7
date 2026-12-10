"use client";
import Link from "next/link";
import { ScrollText, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { Card, ErrorBox, PageHeader, Skeleton, Stat } from "@/components/ui";

const pretty = (k: string) => k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function AdminOverview() {
  const stats = useAsync(() => api.admin.stats());
  const entries = stats.data ? Object.entries(stats.data).filter(([, v]) => typeof v === "number" || typeof v === "string") : [];
  return (
    <>
      <PageHeader eyebrow="Admin" title="Platform overview" subtitle="Operational counters from /admin/stats." />
      {stats.loading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[92px] rounded-2xl" />)}</div>
        : stats.error ? <ErrorBox message={stats.error} onRetry={stats.reload} />
        : <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{entries.map(([k, v]) => <Stat key={k} label={pretty(k)} value={typeof v === "number" ? v.toLocaleString("en-IN") : v} />)}</div>}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card><Link href="/admin/users" className="flex items-center gap-3"><Users className="text-accent" size={18} /><div><div className="font-medium">Users</div><div className="text-xs text-muted">Accounts, roles, MFA status</div></div></Link></Card>
        <Card><Link href="/admin/audit" className="flex items-center gap-3"><ScrollText className="text-accent" size={18} /><div><div className="font-medium">Audit log</div><div className="text-xs text-muted">Hash-chained event trail with integrity verification</div></div></Link></Card>
      </div>
    </>
  );
}
