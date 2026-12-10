"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/useAsync";
import { dt } from "@/lib/format";
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader } from "@/components/ui";

export default function AdminUsers() {
  const users = useAsync(() => api.admin.users());
  const [q, setQ] = useState("");
  const rows = (users.data ?? []).filter((u) => !q || `${u.email} ${u.full_name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader eyebrow="Admin" title="Users" subtitle={users.data ? `${users.data.length} accounts` : undefined} />
      <Card>
        <div className="relative mb-4 max-w-sm">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
          <label htmlFor="uq" className="sr-only">Search users</label>
          <input id="uq" className="input h-9 pl-8" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {users.loading ? <Loading /> : users.error ? <ErrorBox message={users.error} onRetry={users.reload} /> : !rows.length ? <Empty title="No users found" /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="table-tw min-w-[720px]">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>MFA</th><th>Organisation</th><th>Created</th></tr></thead>
              <tbody>{rows.map((u) => (
                <tr key={u.id}><td className="font-medium">{u.full_name || "—"}</td><td className="text-muted">{u.email}</td>
                  <td><Badge tone={u.role === "admin" ? "accent" : "neutral"}>{u.role}</Badge></td>
                  <td>{u.mfa_enrolled ? <Badge tone="up">On</Badge> : <Badge tone="warn">Off</Badge>}</td>
                  <td className="num text-xs text-subtle">{u.org_id ?? "—"}</td><td className="text-xs text-muted">{dt(u.created_at)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
