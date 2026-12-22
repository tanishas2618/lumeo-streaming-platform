"use client";

import { useState } from "react";
import { DataTable, date, type Col } from "@/components/admin/DataTable";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/components/auth/AuthProvider";
import { useToast } from "@/components/ui/Toast";
import { adminApi, type Row } from "@/lib/admin-api";

export default function AdminUsers() {
  const { user: me } = useAuth();
  const { push } = useToast();
  const [target, setTarget] = useState<Row | null>(null);
  const [reload, setReload] = useState(0);
  const next = target?.role === "admin" ? "user" : "admin";

  const cols: Col[] = [
    { key: "name", label: "Name", sort: "name" },
    { key: "email", label: "Email", sort: "email" },
    { key: "role", label: "Role" },
    { key: "createdAt", label: "Joined", sort: "createdAt", render: (r) => date(r) },
    { key: "act", label: "", render: (r) => (r.id === me?.id ? <span className="text-ink-faint">You</span> : <Button size="sm" variant="secondary" onClick={() => setTarget(r)}>{r.role === "admin" ? "Remove admin" : "Make admin"}</Button>) },
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">Users</h1>
        <a className="ml-auto text-sm text-accent underline" href={adminApi.exportUrl("users")}>Export CSV</a>
      </div>
      <DataTable kind="users" cols={cols} searchable reloadKey={reload} defaultSort="createdAt" />
      <ConfirmDialog
        open={!!target} title={next === "admin" ? "Make admin?" : "Remove admin?"} danger={next === "user"}
        description={`${target?.email} will ${next === "admin" ? "get full access to this dashboard" : "lose access to this dashboard"}.`}
        confirmLabel="Confirm" onCancel={() => setTarget(null)}
        onConfirm={async () => {
          try {
            await adminApi.setRole(String(target!.id), next);
            push("Role updated.");
            setReload((n) => n + 1);
          } catch (err) {
            push(err instanceof Error ? err.message : "Could not change the role", "error");
          }
          setTarget(null);
        }}
      />
    </div>
  );
}
