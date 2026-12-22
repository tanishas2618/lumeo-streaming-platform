"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonStyles } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { ProgressItem, Season } from "@/lib/types";

type SeasonListProps = {
  seasons: Season[];
  slug: string;
  progress: Record<string, ProgressItem>;
  /** Season to show first (e.g. the one being watched). */
  initialSeason?: number;
};

export function SeasonList({ seasons, slug, progress, initialSeason }: SeasonListProps) {
  const [active, setActive] = useState(initialSeason ?? seasons[0]?.number ?? 1);
  const season = seasons.find((s) => s.number === active) ?? seasons[0];
  if (!season) return null;

  return (
    <section aria-label="Episodes" className="mt-10">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Seasons">
        {seasons.map((s) => (
          <button
            key={s.number}
            type="button"
            role="tab"
            aria-selected={s.number === active}
            onClick={() => setActive(s.number)}
            className={cn(
              "rounded-control px-4 py-2 text-sm font-medium transition-colors",
              s.number === active ? "bg-ink text-canvas" : "bg-raised text-ink-muted hover:text-ink",
            )}
          >
            Season {s.number}
          </button>
        ))}
      </div>
      <ol className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
        {season.episodes.map((ep) => {
          const p = progress[ep.id];
          const percent = p && p.durationSec > 0 ? Math.min(100, (p.positionSec / p.durationSec) * 100) : 0;
          const label = p?.completed ? "Watch again" : p && p.resumeAt > 0 ? `Resume ${formatTime(p.resumeAt)}` : "Play";
          return (
            <li key={ep.id} className="flex flex-wrap gap-4 p-4">
              <span className="w-6 shrink-0 text-lg font-semibold text-ink-faint">{ep.number}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-medium">{ep.name}</h3>
                  {ep.runtime && <span className="shrink-0 text-sm text-ink-muted">{ep.runtime} min</span>}
                </div>
                <p className="mt-1 text-sm text-ink-muted">{ep.summary}</p>
                {p && !p.completed && percent > 0 && (
                  <div className="mt-3 h-1 w-full max-w-xs overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Watched" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
                  </div>
                )}
                {p?.completed && <p className="mt-2 text-xs uppercase tracking-wider text-ink-faint">Watched</p>}
              </div>
              {ep.hasVideo ? (
                <Link href={`/watch/${slug}?ep=${ep.id}`} className={buttonStyles("secondary", "sm", "self-start")} aria-label={`${label}: episode ${ep.number}, ${ep.name}`}>
                  {label}
                </Link>
              ) : (
                <span className="self-start text-sm text-ink-faint">Not available yet</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
