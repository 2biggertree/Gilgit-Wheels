"use client";

import { useRef, useState } from "react";

type Photo = { key: number; src: string; width: number | null; height: number | null; alt: string };

/**
 * Swipeable photo strip (native scroll-snap, works before JavaScript loads)
 * with previous/next arrows for people using a mouse or who don't swipe.
 */
export function Gallery({ photos, prevLabel, nextLabel }: { photos: Photo[]; prevLabel: string; nextLabel: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const go = (to: number) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: to * el.clientWidth, behavior: "smooth" });
  };

  const arrow =
    "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-2xl leading-none text-white hover:bg-black/75";

  return (
    <div className="relative -mx-4 sm:mx-0" dir="ltr">
      <div
        ref={strip}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="flex snap-x snap-mandatory overflow-x-auto sm:rounded-lg"
      >
        {photos.map((p, i) => (
          <figure key={p.key} className="relative w-full shrink-0 snap-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized on upload, served from CDN */}
            <img
              src={p.src}
              alt={p.alt}
              width={p.width ?? undefined}
              height={p.height ?? undefined}
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : "auto"}
              decoding="async"
              className="aspect-[4/3] w-full bg-stone-200 object-cover"
            />
            <figcaption className="absolute bottom-2 end-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
              {i + 1}/{photos.length}
            </figcaption>
          </figure>
        ))}
      </div>
      {index > 0 && (
        <button type="button" onClick={() => go(index - 1)} aria-label={prevLabel} className={`${arrow} left-2`}>
          ‹
        </button>
      )}
      {index < photos.length - 1 && (
        <button type="button" onClick={() => go(index + 1)} aria-label={nextLabel} className={`${arrow} right-2`}>
          ›
        </button>
      )}
    </div>
  );
}
