"use client";

import { useEffect } from "react";
import { logView } from "@/lib/actions/views";

/** Counts a view once per ad per browser session, so a reload is not a second view. */
export function ViewTracker({ listingId }: { listingId: string }) {
  useEffect(() => {
    const key = `gw-viewed:${listingId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: count the view anyway.
    }
    void logView(listingId).catch(() => {});
  }, [listingId]);
  return null;
}
