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

export function MoreLikeThisRow({ titleId }: Props) {
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;
  const [items, setItems] = useState<Title[]>([]);

  useEffect(() => {
    if (!profileId || !titleId) return;

    let cancelled = false;

    recommendationsApi
      .similar(profileId, titleId)
      .then((result) => {
        if (!cancelled) setItems(result.items);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, titleId]);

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
