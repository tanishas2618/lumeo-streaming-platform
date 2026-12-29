
import Link from "next/link";
import { artStyle } from "@/lib/title-utils";

type PosterCardProps = {
  href: string;
  title: string;
  /** Poster image URL. When absent, a title-based placeholder is drawn. */
  posterUrl?: string;
  meta?: string;
};

export function PosterCard({ href, title, posterUrl, meta }: PosterCardProps) {
  const optimizedPosterUrl = posterUrl
    ?.replace("/artwork/images/", "/artwork/webp/")
    .replace(/\.png(?=($|\?))/i, ".webp");

  return (
    <Link
      href={href}
      prefetch={false}
      className="group relative block aspect-[2/3] w-full overflow-hidden rounded-card bg-raised shadow-card transition duration-300 hover:z-10 hover:scale-105 hover:shadow-pop focus-visible:scale-105"
    >
      {optimizedPosterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={optimizedPosterUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full items-end p-4" style={artStyle(title)}>
          <span className="font-display text-lg font-semibold leading-tight text-ink/80">
            {title}
          </span>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 translate-y-2 bg-gradient-to-t from-black/90 to-transparent p-3 pt-10 opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
        <p className="truncate text-sm font-semibold">{title}</p>
        {meta && <p className="truncate text-xs text-ink-muted">{meta}</p>}
      </div>
    </Link>
  );
}
