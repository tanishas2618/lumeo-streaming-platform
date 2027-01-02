"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FileUpload } from "@/components/admin/FileUpload";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { contentApi, type Episode, type SeasonRow } from "@/lib/admin-api";

const field = "h-10 w-full rounded-control border border-line bg-surface px-3 text-sm";
const list = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
const optNum = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : Number(v));

export default function EditTitle() {
  const { id } = useParams<{ id: string }>();
  const { push } = useToast();
  const [t, setT] = useState<Awaited<ReturnType<typeof contentApi.title>> | null>(null);
  const [seasons, setSeasons] = useState<SeasonRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [del, setDel] = useState<{ kind: "season" | "episode"; id: string; label: string } | null>(null);

  useEffect(() => {
  let cancelled = false;

  const run = async () => {
    try {
      const title = await contentApi.title(id);
      const nextSeasons =
        title.type === "series" ? await contentApi.seasons(id) : [];

      if (!cancelled) {
        setT(title);
        setSeasons(nextSeasons);
      }
    } catch {
      if (!cancelled) {
        setFailed(true);
      }
    }
  };

  void run();

  return () => {
    cancelled = true;
  };
}, [id]);


  const load = async () => {
    try {
      const title = await contentApi.title(id);
      const nextSeasons =
        title.type === "series" ? await contentApi.seasons(id) : [];

      setT(title);
      setSeasons(nextSeasons);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      push(ok);
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : "Something went wrong", "error");
    }
  };

  if (failed) return <p className="text-danger">Could not load this title.</p>;
  if (!t) return <p className="text-ink-muted">Loading…</p>;

  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void act(() => contentApi.update(id, { title: f.get("title"), year: Number(f.get("year")), maturity: f.get("maturity"), language: f.get("language"), runtime: optNum(f.get("runtime")), genres: list(String(f.get("genres"))), cast: list(String(f.get("cast"))), synopsis: f.get("synopsis"), featured: f.get("featured") === "on", published: f.get("published") === "on" }), "Saved.");
  };
  const newEpisode = (seasonId: string) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    void act(() => contentApi.addEpisode(seasonId, { number: Number(f.get("number")), name: f.get("name"), summary: f.get("summary") ?? "", introStart: optNum(f.get("introStart")), introEnd: optNum(f.get("introEnd")) }).then(() => form.reset()), "Episode added.");
  };
  const asEp = (ep: Episode) => ep;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <Link href="/admin/titles" className="text-sm text-accent underline">← Titles</Link>
        <h1 className="font-display text-2xl font-semibold">{t.title}</h1>
      </div>

      <form key={String(t.updatedAt)} onSubmit={save} className="grid gap-3 rounded-card border border-line bg-surface p-4 md:grid-cols-2">
        <input name="title" required defaultValue={t.title} aria-label="Title" className={field} />
        <input name="year" required type="number" defaultValue={t.year} aria-label="Year" className={field} />
        <select name="maturity" defaultValue={t.maturity} aria-label="Maturity rating" className={field}>{["U", "U/A 7+", "U/A 13+", "U/A 16+", "A"].map((m) => <option key={m}>{m}</option>)}</select>
        <input name="language" defaultValue={t.language ?? "English"} aria-label="Language" className={field} />
        <input name="runtime" type="number" min={1} defaultValue={t.runtime} placeholder="Runtime (minutes)" aria-label="Runtime" className={field} />
        <input name="genres" defaultValue={(t.genres ?? []).join(", ")} placeholder="Genres" aria-label="Genres" className={field} />
        <input name="cast" defaultValue={(t.cast ?? []).join(", ")} placeholder="Cast" aria-label="Cast" className={`${field} md:col-span-2`} />
        <textarea name="synopsis" required defaultValue={t.synopsis} aria-label="Synopsis" className={`${field} h-24 py-2 md:col-span-2`} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={t.published} /> Published</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="featured" defaultChecked={t.featured} /> Featured on Browse</label>
        <Button type="submit" className="md:col-span-2">Save changes</Button>
      </form>

      <section className="grid gap-6 rounded-card border border-line bg-surface p-4 md:grid-cols-2">
  <div className="space-y-3">
    <h3 className="text-sm font-semibold">Poster Preview</h3>
    {t.posterUrl ? (
      <Image src={t.posterUrl} alt={`${t.title} poster`} width={160} height={240} unoptimized className="w-40 rounded-lg border border-line object-cover" />
    ) : (
      <div className="flex aspect-[2/3] w-40 items-center justify-center rounded-lg border border-dashed border-line text-sm text-ink-muted">No poster uploaded</div>
    )}
    <FileUpload label="Replace Poster (JPEG, PNG, WebP, up to 5 MB)" path={`/api/admin/titles/${id}/poster`} accept="image/jpeg,image/png,image/webp" done={t.posterUrl ? "uploaded" : null} onUploaded={() => void load()} />
  </div>

  <div className="space-y-3">
    <h3 className="text-sm font-semibold">Backdrop Preview</h3>
    {t.backdropUrl ? (
      <Image src={t.backdropUrl} alt={`${t.title} backdrop`} width={1280} height={720} unoptimized className="aspect-video w-full rounded-lg border border-line object-cover" />
    ) : (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-line text-sm text-ink-muted">No backdrop uploaded</div>
    )}
    <FileUpload label="Replace Backdrop (JPEG, PNG, WebP, up to 5 MB)" path={`/api/admin/titles/${id}/backdrop`} accept="image/jpeg,image/png,image/webp" done={t.backdropUrl ? "uploaded" : null} onUploaded={() => void load()} />
  </div>

  {t.type === "movie" && <FileUpload label="Video (MP4 or WebM)" path={`/api/admin/titles/${id}/video`} accept="video/mp4,video/webm" done={t.hasVideo ? "uploaded" : null} onUploaded={() => void load()} />}
</section>

      {t.type === "series" && (
        <section className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-semibold">Seasons and episodes</h2>
            <Button size="sm" variant="secondary" onClick={() => void act(() => contentApi.addSeason(id, seasons.length ? Math.max(...seasons.map((s) => s.number)) + 1 : 1), "Season added.")}>Add season</Button>
          </div>
          {seasons.length === 0 && <p className="text-ink-muted">No seasons yet.</p>}
          {seasons.map((s) => (
            <div key={s.id} className="space-y-3 rounded-card border border-line p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium">Season {s.number}</h3>
                <Button size="sm" variant="danger" onClick={() => setDel({ kind: "season", id: s.id, label: `Season ${s.number} and its ${s.episodes.length} episode(s)` })}>Delete season</Button>
              </div>
              {s.episodes.map((raw) => {
                const ep = asEp(raw);
                return (
                  <div key={ep.id} className="grid items-end gap-2 border-t border-line pt-3 md:grid-cols-2">
                    <p className="text-sm"><b>E{ep.number}</b> {ep.name} <span className="text-ink-muted">· intro {ep.introStart ?? "Ã¢â‚¬â€œ"}s to {ep.introEnd ?? "Ã¢â‚¬â€œ"}s</span></p>
                    <div className="flex justify-end"><Button size="sm" variant="danger" onClick={() => setDel({ kind: "episode", id: ep.id, label: `Episode ${ep.number}, ${ep.name}` })}>Delete</Button></div>
                    <FileUpload label="Video" path={`/api/admin/episodes/${ep.id}/video`} accept="video/mp4,video/webm" done={ep.hasVideo ? "uploaded" : null} onUploaded={() => void load()} />
                  </div>
                );
              })}
              <form onSubmit={newEpisode(s.id)} className="grid gap-2 border-t border-line pt-3 md:grid-cols-4">
                <input name="number" type="number" min={1} required defaultValue={s.episodes.length + 1} aria-label="Episode number" className={field} />
                <input name="name" required placeholder="Episode name" aria-label="Episode name" className={`${field} md:col-span-3`} />
                <input name="summary" placeholder="Description" aria-label="Description" className={`${field} md:col-span-2`} />
                <input name="introStart" type="number" min={0} placeholder="Intro start (s)" aria-label="Intro start" className={field} />
                <input name="introEnd" type="number" min={0} placeholder="Intro end (s)" aria-label="Intro end" className={field} />
                <Button type="submit" size="sm" className="md:col-span-4">Add episode</Button>
              </form>
            </div>
          ))}
        </section>
      )}

      <ConfirmDialog open={!!del} title="Delete permanently?" danger confirmLabel="Delete" description={`${del?.label} will be removed with its watch progress.`} onCancel={() => setDel(null)}
        onConfirm={() => void act(() => (del!.kind === "season" ? contentApi.deleteSeason(del!.id) : contentApi.deleteEpisode(del!.id)), "Deleted.").then(() => setDel(null))} />
    </div>
  );
}
