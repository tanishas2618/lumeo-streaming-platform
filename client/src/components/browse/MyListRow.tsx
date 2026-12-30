"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Carousel } from "@/components/ui/Carousel";
import { PosterCard } from "@/components/ui/PosterCard";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";
import { watchlistApi } from "@/lib/watchlist-api";
import { titleMeta } from "@/lib/title-utils";
import type { Title } from "@/lib/types";

export function MyListRow() {
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;

  const [result, setResult] = useState<{
    profileId: string;
    items: Title[];
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    if (!profileId) return;

    let cancelled = false;

    watchlistApi
      .list(profileId)
      .then((list) => {
        if (!cancelled) {
          setResult({ profileId, items: list, failed: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ profileId, items: [], failed: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileId]);

  const current = result?.profileId === profileId ? result : null;
  const items = current?.items ?? null;
  const failed = current?.failed ?? false;

  if (!profileId) return null;

  if (items === null) {
    return (
      <section className="space-y-3 px-4 md:px-12" aria-busy="true">
        <div className="h-6 w-32 animate-pulse rounded bg-line" />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="w-36 shrink-0 sm:w-40 md:w-48">
              <PosterCardSkeleton />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (failed) {
    return (
      <p role="alert" className="px-4 text-sm text-ink-muted md:px-12">
        My List could not be loaded. Please refresh the page.
      </p>
    );
  }

  if (items.length === 0) return null;

  return (
    <Carousel title="My List">
      {items.map((title) => (
        <div key={title.id} className="w-36 shrink-0 snap-start sm:w-40 md:w-48">
          <PosterCard
            href={`/title/${title.slug}`}
            title={title.title}
            posterUrl={title.posterUrl}
            meta={titleMeta(title)}
          />
        </div>
      ))}
    </Carousel>
  );
}
