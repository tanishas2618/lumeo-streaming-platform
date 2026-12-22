import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-card bg-raised", className)}
    />
  );
}

export function PosterCardSkeleton() {
  return <Skeleton className="aspect-[2/3] w-full" />;
}
