import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 font-display text-xl font-semibold tracking-[0.2em] text-ink">
      LUMEO
      <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
    </Link>
  );
}
