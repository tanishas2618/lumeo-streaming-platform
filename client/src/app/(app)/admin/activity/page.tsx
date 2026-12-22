"use client";

import { useState } from "react";
import { DataTable, date, type Col } from "@/components/admin/DataTable";
import { adminApi } from "@/lib/admin-api";

const logins: Col[] = [
  { key: "createdAt", label: "Time", render: (r) => date(r) },
  { key: "email", label: "Email" },
  { key: "success", label: "Result", render: (r) => (r.success ? "Signed in" : "Failed") },
  { key: "suspicious", label: "Suspicious", render: (r) => (r.suspicious ? "Yes" : "") },
  { key: "ip", label: "IP" },
];
const audit: Col[] = [
  { key: "createdAt", label: "Time", render: (r) => date(r) },
  { key: "actorEmail", label: "Admin" },
  { key: "action", label: "Action" },
  { key: "summary", label: "Details" },
];

export default function AdminActivity() {
  const [only, setOnly] = useState("");
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-semibold">Login activity</h1>
          <select value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Filter logins" className="h-10 rounded-control border border-line bg-surface px-3 text-sm">
            <option value="">All</option><option value="failed">Failed only</option><option value="suspicious">Suspicious only</option>
          </select>
          <a className="ml-auto text-sm text-accent underline" href={adminApi.exportUrl("logins")}>Export CSV</a>
        </div>
        <DataTable kind="logins" cols={logins} params={only === "failed" ? { success: "false" } : only === "suspicious" ? { suspicious: "true" } : {}} />
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-semibold">Audit log</h2>
        <DataTable kind="audit" cols={audit} />
      </section>
    </div>
  );
}
