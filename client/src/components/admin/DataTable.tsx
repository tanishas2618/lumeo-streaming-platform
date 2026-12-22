"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { adminApi, type Row } from "@/lib/admin-api";

export type Col = { key: string; label: string; sort?: string; render?: (r: Row) => React.ReactNode };
export type Bulk = { label: string; danger?: boolean; confirm?: string; run: (ids: string[]) => Promise<unknown> };
type Props = { kind: string; cols: Col[]; params?: Record<string, string>; searchable?: boolean; bulk?: Bulk[]; reloadKey?: number; defaultSort?: string };

/** Server-side search, sort and pagination, optional row selection with bulk actions. */
export function DataTable({ kind, cols, params = {}, searchable, bulk, reloadKey = 0, defaultSort }: Props) {
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [info, setInfo] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState(defaultSort ?? "");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, setPending] = useState<Bulk | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const paramKey = JSON.stringify(params);

  useEffect(() => {
    const t = setTimeout(() => (setTerm(q), setPage(1)), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const r = await adminApi.list(kind, { ...JSON.parse(paramKey), q: term, page, sort: sort || undefined, order });
      setRows(r.items);
      setInfo({ page: r.page, totalPages: r.totalPages, total: r.total });
      setPicked([]);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [kind, paramKey, term, page, sort, order]);
  useEffect(() => {
  let cancelled = false;

  const run = async () => {
    try {
      const r = await adminApi.list(kind, {
        ...JSON.parse(paramKey),
        q: term,
        page,
        sort: sort || undefined,
        order,
      });

      if (cancelled) return;

      setRows(r.items);
      setInfo({
        page: r.page,
        totalPages: r.totalPages,
        total: r.total,
      });
      setPicked([]);
      setState("ready");
    } catch {
      if (!cancelled) {
        setState("error");
      }
    }
  };

  void run();

  return () => {
    cancelled = true;
  };
}, [kind, paramKey, term, page, sort, order, reloadKey]);

  const run = async () => {
    if (!pending) return;
    try {
      await pending.run(picked);
      push(`${pending.label} done.`);
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : "Action failed", "error");
    }
    setPending(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {searchable && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" className="h-10 w-64 rounded-control border border-line bg-surface px-3 text-sm" />}
        {bulk?.map((b) => (
          <Button key={b.label} size="sm" variant={b.danger ? "danger" : "secondary"} disabled={picked.length === 0} onClick={() => (b.confirm ? setPending(b) : void b.run(picked).then(load))}>
            {b.label} {picked.length > 0 && `(${picked.length})`}
          </Button>
        ))}
        <span className="ml-auto text-sm text-ink-muted">{info.total} total</span>
      </div>
      <div className="overflow-x-auto rounded-card border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-ink-muted">
            <tr>
              {bulk && <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.id) : [])} /></th>}
              {cols.map((c) => (
                <th key={c.key} className="px-3 py-2 font-medium" aria-sort={sort === c.sort ? (order === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sort ? <button type="button" onClick={() => (setSort(c.sort!), setOrder(sort === c.sort && order === "desc" ? "asc" : "desc"))} className="hover:text-ink">{c.label}{sort === c.sort ? (order === "asc" ? " ↑" : " ↓") : ""}</button> : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {state === "loading" && <tr><td colSpan={cols.length + 1} className="px-3 py-6 text-ink-muted">Loading…</td></tr>}
            {state === "error" && <tr><td colSpan={cols.length + 1} className="px-3 py-6 text-danger">Could not load. <button className="underline" onClick={() => void load()}>Retry</button></td></tr>}
            {state === "ready" && rows.length === 0 && <tr><td colSpan={cols.length + 1} className="px-3 py-6 text-ink-muted">Nothing found.</td></tr>}
            {state === "ready" && rows.map((r) => (
              <tr key={r.id}>
                {bulk && <td className="px-3 py-2"><input type="checkbox" aria-label="Select row" checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((i) => i !== r.id))} /></td>}
                {cols.map((c) => <td key={c.key} className="px-3 py-2">{c.render ? c.render(r) : String(r[c.key] ?? "")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3 text-sm">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span>Page {info.page} of {info.totalPages}</span>
        <Button size="sm" variant="secondary" disabled={page >= info.totalPages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
      <ConfirmDialog open={!!pending} title={pending?.label ?? ""} description={pending?.confirm ?? ""} confirmLabel={pending?.label} danger={pending?.danger} onConfirm={() => void run()} onCancel={() => setPending(null)} />
    </div>
  );
}

export const date = (r: Row, k = "createdAt") => new Date(String(r[k])).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
export const rupees = (paise: unknown) => `₹${Number(paise) / 100}`;
