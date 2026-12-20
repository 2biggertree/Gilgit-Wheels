"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createOrder } from "@/lib/actions/payments";

/** Opens (or reuses) the fee order for an unpaid ad and goes to the payment page. */
export function PayFeeButton({ listingId, locale, label, error: errorText }: { listingId: string; locale: string; label: string; error: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => start(async () => {
          setFailed(false);
          const res = await createOrder("ad_fee", listingId);
          if (res.ok) router.push(`/${locale}/pay/${res.id}`);
          else setFailed(true);
        })}
        className="rounded-lg bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {label}
      </button>
      {failed && <p role="alert" className="w-full text-sm text-red-700">{errorText}</p>}
    </>
  );
}
