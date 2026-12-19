"use client";

import { useSaved } from "./FavouritesProvider";

/** A heart that saves or un-saves an ad. "icon" sits on cards; "text" has a word next to it. */
export function FavouriteButton({
  listingId, variant = "icon", removeLabel, className = "",
}: {
  listingId: string;
  variant?: "icon" | "text";
  /** Overrides the "Saved" word, e.g. "Remove" on the saved-ads page. */
  removeLabel?: string;
  className?: string;
}) {
  const { ids, labels, toggle } = useSaved();
  const on = ids.has(listingId);
  const word = on ? (removeLabel ?? labels.saved) : labels.save;
  const heart = <span aria-hidden className={on ? "text-red-600" : ""}>{on ? "♥" : "♡"}</span>;

  if (variant === "text") {
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => void toggle(listingId)}
        className={`inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-sm font-medium ${className}`}
      >
        {heart} {word}
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={word}
      onClick={() => void toggle(listingId)}
      className={`flex size-9 items-center justify-center rounded-full bg-white/90 text-xl leading-none shadow ${className}`}
    >
      {heart}
    </button>
  );
}
