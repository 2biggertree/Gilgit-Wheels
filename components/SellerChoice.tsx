"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import { becomeDealer } from "@/lib/actions/dealer";
import type { Locale } from "@/lib/i18n";
import { localName } from "@/lib/options";
import type { ReferenceData } from "@/lib/types";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const card = "w-full rounded-lg border border-stone-300 bg-white p-4 text-start hover:border-brand";

export function SellerChoice({
  locale, t, districts, towns, initialWhatsapp, initialTownId,
}: {
  locale: Locale;
  t: Dictionary["welcome"];
  districts: ReferenceData["districts"];
  towns: ReferenceData["towns"];
  initialWhatsapp: string;
  initialTownId?: number;
}) {
  const router = useRouter();
  const [dealer, setDealer] = useState(false);
  const [name, setName] = useState("");
  const [townId, setTownId] = useState(initialTownId ? String(initialTownId) : "");
  const [whatsapp, setWhatsapp] = useState(initialWhatsapp);
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const done = `/${locale}/account?welcome=1`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await becomeDealer({ name, townId, whatsapp, address });
      if (!res.ok) return setError(t.errors[res.code]);
      router.replace(`/${locale}/account/dealer`);
      router.refresh();
    });
  }

  if (!dealer) {
    return (
      <div className="space-y-3">
        <button type="button" className={card} onClick={() => router.replace(done)}>
          <span className="block text-lg font-semibold">{t.privateTitle}</span>
          <span className="block text-sm text-stone-600">{t.privateBody}</span>
        </button>
        <button type="button" className={card} onClick={() => setDealer(true)}>
          <span className="block text-lg font-semibold">{t.dealerTitle}</span>
          <span className="block text-sm text-stone-600">{t.dealerBody}</span>
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block space-y-1">
        <span className="font-medium">{t.businessName}</span>
        <input type="text" autoComplete="organization" maxLength={80} dir="auto" autoFocus value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">{t.town}</span>
        <select value={townId} onChange={(e) => setTownId(e.target.value)} className={input}>
          <option value="">{t.townSelect}</option>
          {districts.map((d) => (
            <optgroup key={d.id} label={localName(d, locale)}>
              {towns.filter((tw) => tw.district_id === d.id).map((tw) => (
                <option key={tw.id} value={tw.id}>{localName(tw, locale)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="font-medium">{t.whatsapp}</span>
        <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={input} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">{t.address}</span>
        <input type="text" autoComplete="street-address" maxLength={160} dir="auto" value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
      </label>
      <p className="text-sm text-stone-600">{t.verifyNote}</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex gap-3">
        <button type="button" onClick={() => setDealer(false)} className="rounded-lg border border-stone-300 px-4 py-3 font-medium">{t.back}</button>
        <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
          {busy ? t.working : t.submit}
        </button>
      </div>
    </form>
  );
}
