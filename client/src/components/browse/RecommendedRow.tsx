"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Carousel } from "@/components/ui/Carousel";
import { PosterCard } from "@/components/ui/PosterCard";
import { useToast } from "@/components/ui/Toast";
import { recommendationsApi, type FeedbackType } from "@/lib/recommendations-api";
import type { Title } from "@/lib/types";

const actions: { type: FeedbackType; label: string }[] = [
  { type: "more_like_this", label: "More like this" },
  { type: "not_interested", label: "Not interested" },
  { type: "already_watched", label: "Already watched" },
];

/** Personalised recommendations for the active profile. */
export function RecommendedRow() {
  const { activeProfile } = useAuth();
  const { push } = useToast();
  const profileId = activeProfile?.id;

  const [result, setResult] = useState<{
    profileId: string;
    retryKey: number;
    items: Title[];
    status: "loading" | "ready" | "error";
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!profileId) return;

    let cancelled = false;

    const fetchRecommendations = async () => {
      try {
        const response = await recommendationsApi.list(profileId);
        if (cancelled) return;

        setResult({
          profileId,
          retryKey,
          items: response.items,
          status: "ready",
        });
      } catch {
        if (cancelled) return;

        setResult({
          profileId,
          retryKey,
          items: [],
          status: "error",
        });
      }
    };

    void fetchRecommendations();

    return () => {
      cancelled = true;
    };
  }, [profileId, retryKey]);

  const current =
    result !== null && result.profileId === profileId && result.retryKey === retryKey
      ? result
      : null;

  const status = current?.status ?? "loading";
  const items = current?.items ?? [];

  async function send(title: Title, type: FeedbackType) {
    if (!profileId || busyId) return;

    setBusyId(title.id);

    try {
      await recommendationsApi.feedback(profileId, title.id, type);

      if (type === "more_like_this") {
        push(`We'll show you more like ${title.title}.`);
      } else {
        setResult((current) => current ? { ...current, items: current.items.filter((item) => item.id !== title.id) } : current);
        push(
          type === "not_interested"
            ? `We won't suggest ${title.title} again.`
            : `Marked ${title.title} as watched.`,
        );
      }
    } catch (error) {
      push(
        error instanceof Error ? error.message : "Could not save your choice.",
        "error",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (!profileId) return null;

  if (status === "loading") {
    return (
      <section aria-label="Loading recommendations" aria-busy="true">
        <div className="mb-3 h-6 w-48 animate-pulse rounded bg-raised md:ml-12" />
        <div className="flex gap-3 overflow-hidden px-4 py-4 md:px-12">
          {Array.from({ length: 5 }, (_, index) => (
            <div
              key={index}
              className="w-36 shrink-0 sm:w-40 md:w-48"
            >
              <div className="aspect-[2/3] animate-pulse rounded-card bg-raised" />
              <div className="mt-3 h-3 w-24 animate-pulse rounded bg-raised" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section
        aria-label="Recommendations"
        className="mx-4 rounded-card border border-line bg-raised p-4 md:mx-12"
      >
        <h2 className="font-display text-lg font-semibold">
          Recommended for you
        </h2>
        <p role="alert" className="mt-2 text-sm text-ink-muted">
          We couldn&apos;t load your recommendations. Please check your connection and try again.
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((key) => key + 1)}
          className="mt-3 rounded-control border border-line px-4 py-2 text-sm font-medium hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Try again
        </button>
      </section>
    );
  }

  if (items.length === 0) return null;

  return (
    <Carousel title="Recommended for you">
      {items.map((title) => (
        <div
          key={title.id}
          className="w-36 shrink-0 snap-start sm:w-40 md:w-48"
        >
          <PosterCard
            href={`/title/${title.slug}`}
            title={title.title}
            posterUrl={title.posterUrl}
            meta={`${title.year} · ${title.genres[0] ?? ""}`}
          />

          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1">
            {actions.map((action) => (
              <button
                key={action.type}
                type="button"
                disabled={busyId !== null}
                aria-label={`${action.label}: ${title.title}`}
                onClick={() => void send(title, action.type)}
                className="text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline disabled:cursor-wait disabled:opacity-50"
              >
                {busyId === title.id ? "Saving..." : action.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Carousel>
  );
}
