"use client";

import { useState } from "react";
import { whatsappLink } from "@/lib/whatsapp";
import type { Dictionary } from "@/app/[locale]/dictionaries";

/** The claim link for the seller: copy it, or open WhatsApp with a ready message to the seller's number. */
export function ClaimShare({
  locale, token, name, phone, t,
}: {
  locale: string;
  listingId: string;
  token: string;
  name: string;
  phone: string;
  t: Dictionary["post"]["assisted"];
}) {
  const [copied, setCopied] = useState(false);
  const url = `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${locale}/claim/${token}`;
  const message = t.waMessage.replace("{name}", name).replace("{url}", url);
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">{t.claimIntro}</p>
      <p className="break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-stone-800" dir="ltr">{url}</p>
      <div className="flex flex-wrap gap-2">
        <a href={whatsappLink(phone, message)} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#25D366] px-4 py-2 font-semibold text-white">{t.sendWhatsapp}</a>
        <button
          type="button"
          onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}
          className="rounded-lg border border-brand px-4 py-2 font-semibold"
        >
          {copied ? t.copied : t.copy}
        </button>
      </div>
      <p className="text-xs">{t.claimNote}</p>
    </div>
  );
}
