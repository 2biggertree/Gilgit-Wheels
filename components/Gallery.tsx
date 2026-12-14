"use client";

import { useRef, useState } from "react";

type Photo = { key: number; src: string; width: number | null; height: number | null; alt: string };
type Labels = { prev: string; next: string; enlarge: string; close: string };

const arrow =
  "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-2xl leading-none text-white hover:bg-black/75";

/** Which slide a horizontal snap strip is showing, and a way to move it. */
function useStrip() {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const controls = {
    index,
    onScroll: (e: React.UIEvent<HTMLDivElement>) => {
      const { scrollLeft, clientWidth } = e.currentTarget;
      if (clientWidth) setIndex(Math.round(scrollLeft / clientWidth));
    },
    go: (to: number, behavior: ScrollBehavior = "smooth") => {
      const el = ref.current;
      if (el) el.scrollTo({ left: to * el.clientWidth, behavior });
    },
  };
  // The ref is returned apart from the values that are read while rendering.
  return [ref, controls] as const;
}

function Arrows({ strip, count, labels }: { strip: ReturnType<typeof useStrip>[1]; count: number; labels: Labels }) {
  return (
    <>
      {strip.index > 0 && (
        <button type="button" onClick={() => strip.go(strip.index - 1)} aria-label={labels.prev} className={`${arrow} left-2`}>
          ‹
        </button>
      )}
      {strip.index < count - 1 && (
        <button type="button" onClick={() => strip.go(strip.index + 1)} aria-label={labels.next} className={`${arrow} right-2`}>
          ›
        </button>
      )}
    </>
  );
}

/**
 * Swipeable photo strip (native scroll-snap, works before JavaScript loads)
 * with arrows for mouse users. Tapping a photo opens it full screen, uncropped.
 */
export function Gallery({ photos, labels }: { photos: Photo[]; labels: Labels }) {
  const [stripRef, strip] = useStrip();
  const [fullRef, full] = useStrip();
  const dialog = useRef<HTMLDialogElement>(null);

  function open(i: number) {
    dialog.current?.showModal();
    full.go(i, "instant");
  }

  return (
    <div className="relative -mx-4 sm:mx-0" dir="ltr">
      <div ref={stripRef} onScroll={strip.onScroll} className="flex snap-x snap-mandatory overflow-x-auto sm:rounded-lg">
        {photos.map((p, i) => (
          <figure key={p.key} className="relative w-full shrink-0 snap-center">
            <button type="button" onClick={() => open(i)} aria-label={labels.enlarge} className="block w-full cursor-zoom-in">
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
            </button>
            <figcaption className="pointer-events-none absolute bottom-2 end-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
              {i + 1}/{photos.length}
            </figcaption>
          </figure>
        ))}
      </div>
      <Arrows strip={strip} count={photos.length} labels={labels} />

      {/* Closing leaves the small strip on the photo you were looking at. */}
      <dialog
        ref={dialog}
        onClose={() => strip.go(full.index, "instant")}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white"
      >
        <div className="relative h-full w-full">
          <div ref={fullRef} onScroll={full.onScroll} className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-contain">
            {photos.map((p) => (
              <figure key={p.key} className="h-full w-full shrink-0 snap-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- same file as above */}
                <img src={p.src} alt={p.alt} loading="lazy" className="h-full w-full object-contain" />
              </figure>
            ))}
          </div>
          <Arrows strip={full} count={photos.length} labels={labels} />
          <p className="absolute bottom-4 start-1/2 -translate-x-1/2 rounded bg-black/60 px-2 py-0.5 text-sm">
            {full.index + 1}/{photos.length}
          </p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={labels.close}
            className="absolute end-3 top-[max(0.75rem,env(safe-area-inset-top))] flex size-11 items-center justify-center rounded-full bg-white/20 text-2xl leading-none"
          >
            ✕
          </button>
        </div>
      </dialog>
    </div>
  );
}
