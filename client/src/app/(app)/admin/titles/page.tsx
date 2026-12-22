"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, type Col } from "@/components/admin/DataTable";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { adminApi } from "@/lib/admin-api";

const cols: Col[] = [
  { key: "title", label: "Title", sort: "title" },
  { key: "type", label: "Type" },
  { key: "year", label: "Year", sort: "year" },
  { key: "maturity", label: "Rating" },
  { key: "published", label: "Status", render: (r) => (r.published ? "Published" : "Hidden") },
  { key: "edit", label: "", render: (r) => <Link href={`/admin/titles/${r.id}`} className="text-accent underline">Edit</Link> },
];
const field = "h-10 w-full rounded-control border border-line bg-surface px-3 text-sm";

export default function AdminTitles() {
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const list = (k: string) => String(f.get(k)).split(",").map((s) => s.trim()).filter(Boolean);
    setBusy(true);
    try {
      await adminApi.createTitle({ slug: f.get("slug"), title: f.get("title"), type: f.get("type"), year: Number(f.get("year")), maturity: f.get("maturity"), synopsis: f.get("synopsis"), genres: list("genres"), cast: list("cast"), published: false });
      push("Title created as hidden. Publish it from the table.");
      setOpen(false);
      setReload((n) => n + 1);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not create the title", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">Titles</h1>
        <Button size="sm" className="ml-auto" onClick={() => setOpen(!open)}>{open ? "Close form" : "New title"}</Button>
        <a className="text-sm text-accent underline" href={adminApi.exportUrl("titles")}>Export CSV</a>
      </div>
      {open && (
        <form onSubmit={create} className="grid gap-3 rounded-card border border-line bg-surface p-4 md:grid-cols-2">
          <input name="title" required placeholder="Title" aria-label="Title" className={field} />
          <input name="slug" required placeholder="slug-like-this" aria-label="Slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" className={field} />
          <select name="type" aria-label="Type" className={field}><option value="movie">Movie</option><option value="series">Series</option></select>
          <input name="year" required type="number" min={1888} max={2100} defaultValue={2024} aria-label="Year" className={field} />
          <select name="maturity" aria-label="Maturity rating" className={field}>{["U", "U/A 7+", "U/A 13+", "U/A 16+", "A"].map((m) => <option key={m}>{m}</option>)}</select>
          <input name="genres" placeholder="Genres, comma separated" aria-label="Genres" className={field} />
          <input name="cast" placeholder="Cast, comma separated" aria-label="Cast" className={`${field} md:col-span-2`} />
          <textarea name="synopsis" required maxLength={2000} placeholder="Synopsis" aria-label="Synopsis" className={`${field} h-24 py-2 md:col-span-2`} />
          <Button type="submit" loading={busy} className="md:col-span-2">Create title</Button>
        </form>
      )}
      <DataTable
        kind="titles" cols={cols} searchable reloadKey={reload} defaultSort="createdAt"
        bulk={[
          { label: "Publish", run: (ids) => adminApi.bulkTitles(ids, "publish") },
          { label: "Unpublish", run: (ids) => adminApi.bulkTitles(ids, "unpublish"), confirm: "These titles will disappear from Browse and Search." },
          { label: "Delete", danger: true, confirm: "This permanently deletes the titles with their seasons, episodes, watch progress and feedback.", run: (ids) => adminApi.bulkTitles(ids, "delete") },
        ]}
      />
    </div>
  );
}
