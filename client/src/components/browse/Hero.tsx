
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { artStyle, formatRuntime } from "@/lib/title-utils";
import type { Title } from "@/lib/types";

export function Hero({ title }: { title: Title }) {
  const optimizedBackdropUrl = title.backdropUrl
  ?.replace("/artwork/images/", "/artwork/webp/")
  .replace(/\.png(?=($|\?))/i, ".webp");

  return (
    <section
      className="relative flex min-h-[70vh] items-end overflow-hidden bg-cover bg-center md:min-h-[80vh]"
      style={{
        ...artStyle(title.slug),
        ...(optimizedBackdropUrl
          ? {
              backgroundImage: `url("${optimizedBackdropUrl}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : {}),
      }}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/40 to-transparent" aria-hidden="true" />
      <div className="absolute inset-0 bg-gradient-to-r from-canvas/80 via-transparent to-transparent" aria-hidden="true" />
      <div className="relative w-full max-w-[1600px] px-4 pb-16 md:px-12 md:pb-24">
        <p className="mb-3 text-xs font-medium uppercase tracking-widest text-accent">
          Featured {title.type === "series" ? "series" : "film"}
        </p>
        <h1 className="max-w-2xl font-display text-4xl font-semibold leading-tight md:text-5xl">{title.title}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
          <span>{title.year}</span>
          <span className="rounded-sm border border-ink-faint px-1.5 text-xs">{title.maturity}</span>
          {title.runtime && <span>{formatRuntime(title.runtime)}</span>}
          <span>{title.genres.join(", ")}</span>
        </p>
        <p className="mt-4 line-clamp-3 max-w-xl text-ink/85">{title.synopsis}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {title.type === "movie" && title.hasVideo ? (
            <>
              <ButtonLink href={`/watch/${title.slug}`} size="lg">Play</ButtonLink>
              <ButtonLink href={`/title/${title.slug}`} variant="secondary" size="lg">More info</ButtonLink>
            </>
          ) : (
            <ButtonLink href={`/title/${title.slug}`} size="lg">View details</ButtonLink>
          )}
        </div>
      </div>
    </section>
  );
}

export function HeroSkeleton() {
  return <Skeleton className="min-h-[70vh] w-full rounded-none md:min-h-[80vh]" />;
}
