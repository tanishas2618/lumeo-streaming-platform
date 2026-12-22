"use client";

import { useState } from "react";
import { upload } from "@/lib/admin-api";
import { useToast } from "@/components/ui/Toast";

type Props = { label: string; path: string; accept: string; done: string | null; onUploaded: () => void };

export function FileUpload({ label, path, accept, done, onUploaded }: Props) {
  const { push } = useToast();
  const [pct, setPct] = useState<number | null>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPct(0);
    try {
      await upload(path, file, setPct);
      push(`${label} uploaded.`);
      onUploaded();
    } catch (err) {
      push(err instanceof Error ? err.message : "Upload failed", "error");
    } finally {
      setPct(null);
    }
  }

  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span> <span className="text-ink-muted">{done ?? "none yet"}</span>
      <input type="file" accept={accept} onChange={pick} disabled={pct !== null} className="block w-full text-sm" />
      {pct !== null && <progress value={pct} max={100} aria-label={`${label} upload progress`} className="w-full" />}
    </label>
  );
}
