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

/** Personalised picks for the active profile, with feedback buttons under each poster. */
export function RecommendedRow() {
  const { activeProfile } = useAuth();
  const { push } = useToast();
  const profileId = activeProfile?.id;
  const [items, setItems] = useState<Title[] | null>(null);

  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    recommendationsApi
      .list(profileId)
      .then((r) => !cancelled && setItems(r.items))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  async function send(title: Title, type: FeedbackType) {
    if (!profileId) return;
    try {
      await recommendationsApi.feedback(profileId, title.id, type);
      if (type === "more_like_this") push(`We'll show you more like ${title.title}.`);
      else {
        setItems((list) => list?.filter((t) => t.id !== title.id) ?? null);
        push(type === "not_interested" ? `We won't suggest ${title.title} again.` : `Marked ${title.title} as watched.`);
      }
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not save your choice.", "error");
    }
  }

  if (!items || items.length === 0) return null;

  return (
    <Carousel title="Recommended for you">
      {items.map((t) => (
        <div key={t.id} className="w-36 shrink-0 snap-start sm:w-40 md:w-48">
          <PosterCard href={`/title/${t.slug}`} title={t.title} posterUrl={t.posterUrl} meta={`${t.year} · ${t.genres[0] ?? ""}`} />
          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1">
            {actions.map((a) => (
              <button key={a.type} type="button" onClick={() => void send(t, a.type)} className="text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline">
                {a.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Carousel>
  );
}
