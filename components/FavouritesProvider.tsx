"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Locale } from "@/lib/i18n";

const PENDING = "gw:pending-favourite";

type Labels = { save: string; saved: string };
type Value = { ids: Set<string>; signedIn: boolean; labels: Labels; toggle: (listingId: string) => Promise<void> };

const Ctx = createContext<Value | null>(null);

export function useSaved() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSaved needs <FavouritesProvider>");
  return v;
}

/**
 * Knows which ads the signed-in visitor has saved. Loaded in the browser so the
 * cached public pages stay cached. A heart tapped while signed out is remembered
 * and saved right after logging in.
 */
export function FavouritesProvider({ locale, labels, children }: { locale: Locale; labels: Labels; children: React.ReactNode }) {
  const router = useRouter();
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      const { data: { session } } = await supabase!.auth.getSession();
      if (cancelled) return;
      if (!session) {
        setSignedIn(false);
        setIds(new Set());
        return;
      }
      const pending = window.localStorage.getItem(PENDING);
      if (pending) {
        window.localStorage.removeItem(PENDING);
        await supabase!.from("favourites").insert({ listing_id: pending });
      }
      const { data } = await supabase!.from("favourites").select("listing_id").limit(200);
      if (cancelled) return;
      setSignedIn(true);
      setIds(new Set(((data ?? []) as { listing_id: string }[]).map((r) => r.listing_id)));
    }

    void load();
    const { data: sub } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") void load();
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const toggle = useCallback(
    async (listingId: string) => {
      if (!signedIn) {
        window.localStorage.setItem(PENDING, listingId);
        router.push(`/${locale}/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const supabase = getSupabaseBrowser();
      if (!supabase) return;
      const had = ids.has(listingId);
      const set = (on: boolean) =>
        setIds((prev) => {
          const next = new Set(prev);
          if (on) next.add(listingId);
          else next.delete(listingId);
          return next;
        });
      set(!had); // show it at once; undo if the database says no
      const { error } = had
        ? await supabase.from("favourites").delete().eq("listing_id", listingId)
        : await supabase.from("favourites").insert({ listing_id: listingId });
      if (error) set(had);
    },
    [signedIn, ids, locale, router],
  );

  const value = useMemo(() => ({ ids, signedIn, labels, toggle }), [ids, signedIn, labels, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
