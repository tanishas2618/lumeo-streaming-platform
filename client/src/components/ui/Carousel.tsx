"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type CarouselProps = {
  title: string;
  children: React.ReactNode;
};

export function Carousel({ title, children }: CarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const update = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update]);

  const scrollByPage = (direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.9, behavior: "smooth" });
  };

  const arrow =
    "absolute top-8 bottom-0 z-20 hidden w-12 items-center justify-center bg-canvas/70 text-ink opacity-0 transition hover:bg-canvas/90 group-hover/row:opacity-100 focus-visible:opacity-100 md:flex";

  return (
    <section aria-label={title} className="group/row relative">
      <h2 className="mb-3 px-4 font-display text-lg font-semibold md:px-12 md:text-xl">
        {title}
      </h2>
      <div className="relative">
        {canPrev && (
          <button type="button" aria-label={`Scroll ${title} left`} onClick={() => scrollByPage(-1)} className={`${arrow} left-0`}>
            <Chevron direction="left" />
          </button>
        )}
        <div
          ref={trackRef}
          onScroll={update}
          className="scrollbar-none flex snap-x gap-2 overflow-x-auto px-4 py-4 md:gap-3 md:px-12"
        >
          {children}
        </div>
        {canNext && (
          <button type="button" aria-label={`Scroll ${title} right`} onClick={() => scrollByPage(1)} className={`${arrow} right-0`}>
            <Chevron direction="right" />
          </button>
        )}
      </div>
    </section>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
    </svg>
  );
}
