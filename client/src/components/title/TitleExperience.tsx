"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { buttonStyles } from "@/components/ui/Button";
import { formatTime } from "@/lib/format";
import { progressApi } from "@/lib/progress-api";
import { watchlistApi } from "@/lib/watchlist-api";
import type { ProgressItem, Season, Title } from "@/lib/types";
import { SeasonList } from "./SeasonList";

type Props = { title: Title; seasons?: Season[]; children?: React.ReactNode };

type Target = { href: string; label: string; percent: number } | null;

export function TitleExperience({ title, seasons, children }: Props) {
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;

  const [progressResult, setProgressResult] = useState<{
    key: string;
    items: ProgressItem[];
  } | null>(null);

  const [watchlistResult, setWatchlistResult] = useState<{
    key: string;
    inWatchlist: boolean;
  } | null>(null);

  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [watchlistError, setWatchlistError] = useState("");

  const dataKey = `${profileId ?? ""}:${title.id}:${title.slug}`;

  const items =
    progressResult?.key === dataKey ? progressResult.items : null;

  const inWatchlist =
    watchlistResult?.key === dataKey
      ? watchlistResult.inWatchlist
      : null;

  useEffect(() => {
    if (!profileId) return;

    let cancelled = false;

    progressApi
      .forTitle(profileId, title.slug)
      .then((list) => {
        if (!cancelled) {
          setProgressResult({ key: dataKey, items: list });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProgressResult({ key: dataKey, items: [] });
        }
      });

    watchlistApi
      .list(profileId)
      .then((list) => {
        if (!cancelled) {
          setWatchlistResult({
            key: dataKey,
            inWatchlist: list.some((item) => item.id === title.id),
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWatchlistResult({ key: dataKey, inWatchlist: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, title.slug, title.id, dataKey]);

  const toggleWatchlist = async () => {
    if (!profileId || watchlistBusy || inWatchlist === null) return;

    setWatchlistBusy(true);
    setWatchlistError("");

    try {
      if (inWatchlist) {
        await watchlistApi.remove(profileId, title.id);
        setWatchlistResult({ key: dataKey, inWatchlist: false });
      } else {
        await watchlistApi.add(profileId, title.id);
        setWatchlistResult({ key: dataKey, inWatchlist: true });
      }
    } catch (error) {
      setWatchlistError(
        error instanceof Error ? error.message : "Unable to update My List."
      );
    } finally {
      setWatchlistBusy(false);
    }
  };

  const byEpisode = useMemo(
    () => Object.fromEntries(
      (items ?? [])
        .filter((i) => i.episodeId)
        .map((i) => [i.episodeId as string, i])
    ),
    [items]
  );

  const { target, season } = useMemo(
    () => computeTarget(title, seasons, items),
    [title, seasons, items]
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 py-6">
        {target ? (
          <div className="max-w-xs flex-1">
            <Link href={target.href} className={buttonStyles("primary", "lg", "w-full")}>
              {target.label}
            </Link>

            {target.percent > 0 && (
              <div
                className="mt-3 h-1 w-full overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-label="Watched"
                aria-valuenow={target.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-accent"
                  style={{ width: `${target.percent}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-ink-muted">Not available to watch yet.</p>
        )}

        {profileId && (
          <button
            type="button"
            onClick={toggleWatchlist}
            disabled={watchlistBusy || inWatchlist === null}
            aria-pressed={inWatchlist === true}
            className={buttonStyles("secondary", "lg")}
          >
            {watchlistBusy
              ? "Updating..."
              : inWatchlist === null
                ? "Loading My List..."
                : inWatchlist
                  ? "? Added to My List"
                  : "+ Add to My List"}
          </button>
        )}
      </div>

      {watchlistError && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {watchlistError}
        </p>
      )}

      {children}

      {seasons && seasons.length > 0 && (
        <SeasonList
          key={season}
          seasons={seasons}
          slug={title.slug}
          progress={byEpisode}
          initialSeason={season}
        />
      )}
    </>
  );
}

function computeTarget(
  title: Title,
  seasons: Season[] | undefined,
  items: ProgressItem[] | null
): { target: Target; season?: number } {
  const pct = (p?: ProgressItem) =>
    p && p.durationSec > 0 && !p.completed
      ? Math.round((p.positionSec / p.durationSec) * 100)
      : 0;

  if (title.type === "movie") {
    if (!title.hasVideo) return { target: null };

    const p = items?.[0];
    const label = p?.completed
      ? "Watch again"
      : p && p.resumeAt > 0
        ? `Resume from ${formatTime(p.resumeAt)}`
        : "Play";

    return {
      target: {
        href: `/watch/${title.slug}`,
        label,
        percent: pct(p),
      },
    };
  }

  const flat = (seasons ?? []).flatMap((s) =>
    s.episodes.map((e) => ({ ...e, season: s.number }))
  );

  const playable = flat.filter((e) => e.hasVideo);
  if (playable.length === 0) return { target: null };

  const latest = items?.find((i) => i.episodeId);
  const latestEp = latest && flat.find((e) => e.id === latest.episodeId);
  const tag = (e: { season: number; number: number }) =>
    `S${e.season} E${e.number}`;

  if (latest && latestEp && !latest.completed) {
    return {
      target: {
        href: `/watch/${title.slug}?ep=${latestEp.id}`,
        label: `Resume ${tag(latestEp)} from ${formatTime(latest.resumeAt)}`,
        percent: pct(latest),
      },
      season: latestEp.season,
    };
  }

  if (latestEp) {
    const next = playable[playable.findIndex((e) => e.id === latestEp.id) + 1];

    if (next) {
      return {
        target: {
          href: `/watch/${title.slug}?ep=${next.id}`,
          label: `Play ${tag(next)}`,
          percent: 0,
        },
        season: next.season,
      };
    }
  }

  const first = playable[0];

  return {
    target: {
      href: `/watch/${title.slug}?ep=${first.id}`,
      label: `Play ${tag(first)}`,
      percent: 0,
    },
    season: first.season,
  };
}
