"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { saveSearch } from "@/lib/actions/saved";
import type { Locale } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import { useSaved } from "./FavouritesProvider";

/** "Save this search": stores the current filters under a name. Signed-out visitors are sent to log in first. */
export function SaveSearchForm({ locale, query, t }: { locale: Locale; query: string; t: Dictionary["saved"] }) {
  const { signedIn } = useSaved();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const button = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium";

  if (!signedIn) {
    const next = `/${locale}/search${query ? `?${query}` : ""}`;
    return <Link href={`/${locale}/login?next=${encodeURIComponent(next)}`} className={`${button} inline-block`}>🔔 {t.searches.signIn}</Link>;
  }
  if (done) {
    return (
      <p role="status" className="text-sm text-emerald-800">
        {t.searches.savedNote}{" "}
        <Link href={`/${locale}/account/searches`} className="underline">{t.searches.seeAll}</Link>
      </p>
    );
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className={button}>🔔 {t.searches.saveThis}</button>;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await saveSearch({ name, query });
      if (!res.ok) return setError(t.searches.errors[res.code]);
      setDone(true);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3" noValidate>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t.searches.name}</span>
        <input
          type="text" maxLength={60} dir="auto" autoFocus value={name} placeholder={t.searches.namePlaceholder}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-stone-300 px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
        />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {busy ? t.searches.saving : t.searches.save}
      </button>
    </form>
  );
}
