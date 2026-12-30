"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Carousel } from "@/components/ui/Carousel";
import { PosterCard } from "@/components/ui/PosterCard";
import { recommendationsApi } from "@/lib/recommendations-api";
import type { Title } from "@/lib/types";

type Props = {
  titleId: string;
};

type LoadStatus = "idle" | "loading" | "ready" | "error";

export function MoreLikeThisRow({ titleId }: Props) {
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;

  const [result, setResult] = useState<{
    profileId: string;
    titleId: string;
    retryKey: number;
    items: Title[];
    status: LoadStatus;
  } | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!profileId || !titleId) return;

    let cancelled = false;

    recommendationsApi
      .similar(profileId, titleId)
      .then((response) => {
        if (cancelled) return;

        setResult({
          profileId,
          titleId,
          retryKey,
          items: response.items,
          status: "ready",
        });
      })
      .catch(() => {
        if (cancelled) return;

        setResult({
          profileId,
          titleId,
          retryKey,
          items: [],
          status: "error",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, titleId, retryKey]);

  const current =
    result !== null &&
    result.profileId === profileId &&
    result.titleId === titleId &&
    result.retryKey === retryKey
      ? result
      : null;

  const status: LoadStatus = !profileId || !titleId
    ? "idle"
    : current?.status ?? "loading";

  const items = current?.items ?? [];

  if (status === "idle") return null;

  if (status === "loading") {
    return (
      <section className="mt-10" aria-busy="true" aria-label="Loading similar titles">
        <div className="mb-4 h-6 w-40 animate-pulse rounded bg-raised" />
        <div className="flex gap-3 overflow-hidden">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="aspect-[2/3] w-36 shrink-0 animate-pulse rounded-card bg-raised sm:w-40 md:w-48"
            />
          ))}
        </div>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section className="mt-10" aria-live="polite">
        <h2 className="mb-3 text-lg font-semibold">More Like This</h2>
        <p className="text-sm text-ink-muted">
          Similar titles couldn&apos;t be loaded.
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((value) => value + 1)}
          className="mt-3 rounded-button border border-ink-faint px-4 py-2 text-sm font-medium transition hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          Try again
        </button>
      </section>
    );
  }

  if (items.length === 0) return null;

  return (
    <section className="mt-10">
      <Carousel title="More Like This">
        {items.map((item) => (
          <div
            key={item.slug}
            className="w-36 shrink-0 snap-start sm:w-40 md:w-48"
          >
            <PosterCard
              href={`/title/${item.slug}`}
              title={item.title}
              posterUrl={item.posterUrl}
              meta={`${item.year} · ${item.genres[0] ?? ""}`}
            />
          </div>
        ))}
      </Carousel>
    </section>
  );
}
