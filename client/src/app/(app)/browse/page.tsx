import { cookies } from "next/headers";
import { Suspense } from "react";
import { RecommendedRow } from "@/components/browse/RecommendedRow";
import { ContinueWatchingRow } from "@/components/browse/ContinueWatchingRow";
import { MyListRow } from "@/components/browse/MyListRow";
import { Hero, HeroSkeleton } from "@/components/browse/Hero";
import { RowsSkeleton, TitleRow } from "@/components/browse/TitleRow";
import { titlesApi } from "@/lib/titles-api";

export const metadata = { title: "Browse Â· Lumeo" };

export default function BrowsePage() {
  return (
    <main>
      <Suspense fallback={<HeroSkeleton />}>
        <FeaturedHero />
      </Suspense>
      <div className="relative z-10 -mt-10 space-y-4">
        <ContinueWatchingRow />
        <MyListRow />
        <RecommendedRow />
        <Suspense fallback={<RowsSkeleton />}>
          <Rows />
        </Suspense>
      </div>
    </main>
  );
}

const isKids = async () => (await cookies()).get("lumeo_kids")?.value === "1";

async function FeaturedHero() {
  const title = await titlesApi.featured(await isKids());
  if (!title) {
    return (
      <section className="flex min-h-[50vh] items-center justify-center px-4 text-center">
        <div>
          <h1 className="font-display text-2xl font-semibold">Nothing to watch yet</h1>
          <p className="mt-2 text-ink-muted">The catalogue is empty. Content will appear here once it is published.</p>
        </div>
      </section>
    );
  }
  return <Hero title={title} />;
}

async function Rows() {
  const { items } = await titlesApi.list({ limit: 50 }, await isKids());
  const genres = Array.from(new Set(items.flatMap((t) => t.genres))).sort();
  return (
    <>
      <TitleRow heading="Movies" titles={items.filter((t) => t.type === "movie")} />
      <TitleRow heading="Series" titles={items.filter((t) => t.type === "series")} />
      {genres.map((g) => {
        const inGenre = items.filter((t) => t.genres.includes(g));
        return inGenre.length >= 2 ? <TitleRow key={g} heading={g} titles={inGenre} /> : null;
      })}
    </>
  );
}
