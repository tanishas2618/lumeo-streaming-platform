import { Carousel } from "@/components/ui/Carousel";
import { PosterCard } from "@/components/ui/PosterCard";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";
import { titleMeta } from "@/lib/title-utils";
import type { Title } from "@/lib/types";

export function TitleRow({ heading, titles }: { heading: string; titles: Title[] }) {
  if (titles.length === 0) return null;
  return (
    <Carousel title={heading}>
      {titles.map((t) => (
        <div key={t.id} className="w-36 shrink-0 snap-start sm:w-40 md:w-48">
          <PosterCard href={`/title/${t.slug}`} title={t.title} posterUrl={t.posterUrl} meta={titleMeta(t)} />
        </div>
      ))}
    </Carousel>
  );
}

export function RowsSkeleton() {
  return (
    <div className="space-y-8 px-4 md:px-12" aria-busy="true">
      {[0, 1].map((i) => (
        <div key={i} className="flex gap-3 overflow-hidden">
          {Array.from({ length: 7 }).map((_, j) => (
            <div key={j} className="w-36 shrink-0 sm:w-40 md:w-48">
              <PosterCardSkeleton />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
