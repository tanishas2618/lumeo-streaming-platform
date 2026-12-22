"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PosterCard } from "@/components/ui/PosterCard";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";
import { titlesApi } from "@/lib/titles-api";
import { titleMeta } from "@/lib/title-utils";
import { cn } from "@/lib/cn";
import type { Title } from "@/lib/types";

const PAGE_SIZE = 18;

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [genres, setGenres] = useState<string[]>([]);
  const [results, setResults] = useState<Title[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    titlesApi.genres().then(setGenres).catch(() => setGenres([]));
  }, []);

  // Debounced fetch. State is only set inside the timer/promise callbacks.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const data = await titlesApi.list({ q: query.trim() || undefined, genre: genre ?? undefined, page, limit: PAGE_SIZE });
        if (cancelled) return;
        setResults((prev) => (page === 1 ? data.items : [...prev, ...data.items]));
        setTotal(data.total);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Search failed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, genre, page, attempt]);

  const hasMore = results.length < total;

  return (
    <main className="mx-auto max-w-[1600px] px-4 pb-10 pt-28 md:px-12">
      <h1 className="font-display text-3xl font-semibold">Search</h1>
      <label htmlFor="q" className="sr-only">Search titles or cast</label>
      <input
        id="q"
        type="search"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        placeholder="Search titles or cast"
        className="mt-5 h-12 w-full max-w-xl rounded-control border border-line bg-surface px-4 placeholder:text-ink-faint focus:border-accent focus:outline-none"
      />
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by genre">
        {genres.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={genre === g}
            onClick={() => { setGenre(genre === g ? null : g); setPage(1); }}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
              genre === g ? "border-accent bg-accent text-accent-ink" : "border-line text-ink-muted hover:text-ink",
            )}
          >
            {g}
          </button>
        ))}
      </div>

      <p className="mt-6 text-sm text-ink-muted" aria-live="polite">
        {error ? "" : loading && results.length === 0 ? "Searching…" : `${total} ${total === 1 ? "result" : "results"}`}
      </p>

      {error ? (
        <div role="alert" className="mt-6 rounded-card border border-line bg-surface p-8 text-center">
          <h2 className="font-display text-xl font-semibold">Search is unavailable</h2>
          <p className="mt-1 text-ink-muted">{error}</p>
          <div className="mt-4"><Button onClick={() => setAttempt((a) => a + 1)}>Try again</Button></div>
        </div>
      ) : !loading && results.length === 0 ? (
        <div className="mt-6 rounded-card border border-line bg-surface p-10 text-center">
          <h2 className="font-display text-xl font-semibold">No matches</h2>
          <p className="mt-1 text-ink-muted">Try a different title, actor or genre.</p>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {results.map((t) => (
              <PosterCard key={t.id} href={`/title/${t.slug}`} title={t.title} posterUrl={t.posterUrl} meta={titleMeta(t)} />
            ))}
            {loading && Array.from({ length: results.length === 0 ? 6 : 0 }).map((_, i) => <PosterCardSkeleton key={i} />)}
          </div>
          {hasMore && (
            <div className="mt-8 text-center">
              <Button variant="secondary" loading={loading} onClick={() => setPage((p) => p + 1)}>Load more</Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
