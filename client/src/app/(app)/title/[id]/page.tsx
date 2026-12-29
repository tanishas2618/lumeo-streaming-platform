import { cookies } from "next/headers";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { TitleExperience } from "@/components/title/TitleExperience";
import { MoreLikeThisRow } from "@/components/title/MoreLikeThisRow";
import { Skeleton } from "@/components/ui/Skeleton";
import { artStyle, formatRuntime } from "@/lib/title-utils";
import { titlesApi } from "@/lib/titles-api";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const detail = await titlesApi.detail(id).catch(() => null);
  return { title: detail ? `${detail.title.title} Ã‚Â· Lumeo` : "Lumeo" };
}

export default function TitlePage({ params }: Props) {
  return (
    <Suspense fallback={<TitleSkeleton />}>
      <TitleContent params={params} />
    </Suspense>
  );
}

function TitleSkeleton() {
  return (
    <main aria-busy="true">
      <Skeleton className="h-[55vh] w-full rounded-none" />
      <div className="mx-auto mt-8 max-w-5xl space-y-3 px-4 md:px-12">
        <Skeleton className="h-5 w-full max-w-xl" />
        <Skeleton className="h-5 w-full max-w-lg" />
        <Skeleton className="h-5 w-2/3 max-w-md" />
      </div>
    </main>
  );
}

async function TitleContent({ params }: Props) {
  const { id } = await params;
  const detail = await titlesApi.detail(id, (await cookies()).get("lumeo_kids")?.value === "1");
  if (!detail) notFound();
  const { title: t, seasons } = detail;

  return (
    <main>
      <section
        className="relative flex min-h-[55vh] items-end overflow-hidden bg-cover bg-center"
        style={{
          ...artStyle(t.slug),
          ...(t.backdropUrl ? {
            backgroundImage: `url("${t.backdropUrl.replace("/artwork/images/", "/artwork/webp/").replace(/\.png(?=($|\?))/i, ".webp")}")`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          } : {}),
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/50 to-transparent" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-r from-canvas/80 via-canvas/30 to-transparent" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-5xl px-4 pb-10 pt-32 md:px-12">
          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-widest text-accent">{t.type === "series" ? "Series" : "Film"}</p>
            <h1 className="font-display text-4xl font-semibold md:text-5xl">{t.title}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
              <span>{t.year}</span>
              <span className="rounded-sm border border-ink-faint px-1.5 text-xs">{t.maturity}</span>
              {t.runtime && <span>{formatRuntime(t.runtime)}</span>}
              {seasons && <span>{seasons.length} {seasons.length === 1 ? "season" : "seasons"}</span>}
            </p>
          </div>

        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 md:px-12">
        <TitleExperience title={t} seasons={seasons}>
          <div className="grid gap-8 md:grid-cols-[2fr_1fr]">
            <p className="text-lg leading-relaxed text-ink/90">{t.synopsis}</p>
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-ink-faint">Cast</dt>
                <dd className="mt-1 text-ink-muted">{t.cast.join(", ")}</dd>
              </div>
              <div>
                <dt className="text-ink-faint">Genres</dt>
                <dd className="mt-1 text-ink-muted">{t.genres.join(", ")}</dd>
              </div>
            </dl>
          </div>
        </TitleExperience>
        <MoreLikeThisRow titleId={t.id} />
        <div className="mt-10">
          <ButtonLink href="/browse" variant="secondary">
            Back to browse
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
