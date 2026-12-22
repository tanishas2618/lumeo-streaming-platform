"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Carousel } from "@/components/ui/Carousel";
import { PosterCard } from "@/components/ui/PosterCard";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";

const swatches = [
  ["canvas", "bg-canvas"],
  ["surface", "bg-surface"],
  ["raised", "bg-raised"],
  ["line", "bg-line"],
  ["accent", "bg-accent"],
  ["danger", "bg-danger"],
  ["success", "bg-success"],
] as const;

const labels = ["Title one", "Title two", "Title three", "Title four", "Title five", "Title six", "Title seven", "Title eight", "Title nine", "Title ten"];

export default function DesignSystemPage() {
  const [loading, setLoading] = useState(false);
  const [showSkeletons, setShowSkeletons] = useState(false);

  const runLoading = () => {
    setLoading(true);
    setTimeout(() => setLoading(false), 1500);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-14 py-12">
      <header className="px-4 md:px-12">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">Lumeo</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Design system</h1>
        <p className="mt-2 max-w-xl text-ink-muted">
          Component reference used during development. Poster tiles below are placeholders; real artwork arrives with the backend.
        </p>
      </header>

      <section className="px-4 md:px-12">
        <h2 className="mb-4 font-display text-xl font-semibold">Colour</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-7">
          {swatches.map(([name, cls]) => (
            <div key={name}>
              <div className={`${cls} h-16 rounded-card border border-line`} />
              <p className="mt-1 text-xs text-ink-muted">{name}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="px-4 md:px-12">
        <h2 className="mb-4 font-display text-xl font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button disabled>Disabled</Button>
          <Button loading={loading} onClick={runLoading}>
            {loading ? "Loading" : "Click for loading state"}
          </Button>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-4 md:px-12">
          <h2 className="font-display text-xl font-semibold">Carousel and cards</h2>
          <Button size="sm" variant="secondary" onClick={() => setShowSkeletons((v) => !v)}>
            {showSkeletons ? "Show cards" : "Show loading skeletons"}
          </Button>
        </div>
        <Carousel title="Trending now">
          {labels.map((label) => (
            <div key={label} className="w-36 shrink-0 snap-start sm:w-40 md:w-48">
              {showSkeletons ? (
                <PosterCardSkeleton />
              ) : (
                <PosterCard href="/design-system" title={label} meta="2024 · Drama" />
              )}
            </div>
          ))}
        </Carousel>
      </section>
    </main>
  );
}
