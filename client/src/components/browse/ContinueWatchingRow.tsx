
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Carousel } from "@/components/ui/Carousel";
import { useToast } from "@/components/ui/Toast";
import { formatTime } from "@/lib/format";
import { continueApi } from "@/lib/progress-api";
import { artStyle } from "@/lib/title-utils";
import type { ContinueItem } from "@/lib/types";

export function ContinueWatchingRow() {
  const { activeProfile } = useAuth();
  const { push } = useToast();
  const profileId = activeProfile?.id;
  const [items, setItems] = useState<ContinueItem[] | null>(null);

  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;

    continueApi
      .list(profileId)
      .then((list) => !cancelled && setItems(list))
      .catch(() => !cancelled && setItems([]));

    return () => {
      cancelled = true;
    };
  }, [profileId]);

  async function remove(item: ContinueItem) {
    if (!profileId) return;

    try {
      await continueApi.remove(profileId, item.title.id);
      setItems((list) =>
        list?.filter((i) => i.title.id !== item.title.id) ?? null
      );
      push(`Removed ${item.title.title} from Continue Watching.`);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not remove it.", "error");
    }
  }

  if (!items || items.length === 0) return null;

  return (
    <Carousel title="Continue Watching">
      {items.map((item) => (
        <ContinueCard
          key={item.title.id}
          item={item}
          onRemove={() => void remove(item)}
        />
      ))}
    </Carousel>
  );
}

function ContinueCard({
  item,
  onRemove,
}: {
  item: ContinueItem;
  onRemove: () => void;
}) {
  const href =
    item.kind === "episode" && item.episode
      ? `/watch/${item.title.slug}?ep=${item.episode.id}`
      : `/watch/${item.title.slug}`;

  const detail = item.episode
    ? `S${item.episode.seasonNumber} E${item.episode.number} · ${item.episode.name}`
    : `${formatTime(item.durationSec - item.positionSec)} left`;

  const artworkUrl = (item.title.backdropUrl || item.title.posterUrl)
    ?.replace("/artwork/images/", "/artwork/webp/")
    .replace(/\.png(?=($|\?))/i, ".webp");

  return (
    <div className="group relative w-64 shrink-0 snap-start md:w-72">
      <Link
        href={href}
        prefetch={false}
        className="block overflow-hidden rounded-card bg-raised shadow-card transition duration-300 hover:z-10 hover:scale-105 hover:shadow-pop focus-visible:scale-105"
      >
        <div className="relative aspect-video overflow-hidden">
          {artworkUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artworkUrl}
              alt={item.title.title}
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          ) : (
            <div
              className="flex size-full items-end p-3"
              style={artStyle(item.title.slug)}
            >
              <span className="font-display font-semibold">
                {item.title.title}
              </span>
            </div>
          )}

          <span
            className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
            aria-hidden="true"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-black/60 ring-2 ring-white">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z" />
              </svg>
            </span>
          </span>

          <span
            className="absolute inset-x-0 bottom-0 h-1 bg-black/50"
            role="progressbar"
            aria-label="Watched"
            aria-valuenow={item.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span
              className="block h-full bg-accent"
              style={{ width: `${item.percent}%` }}
            />
          </span>
        </div>

        <div className="p-3">
          <p className="truncate text-sm font-semibold">{item.title.title}</p>
          <p className="truncate text-xs text-ink-muted">{detail}</p>
        </div>
      </Link>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.title.title} from Continue Watching`}
        className="absolute right-2 top-2 z-20 flex size-8 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition hover:bg-black group-hover:opacity-100 focus-visible:opacity-100"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}
