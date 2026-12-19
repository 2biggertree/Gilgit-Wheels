"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitPayment } from "@/lib/actions/payments";
import { extFor, resizePhoto } from "@/lib/images";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/plans";
import type { Dictionary } from "@/app/[locale]/dictionaries";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

/** "I have paid": method, transaction id and an optional screenshot (shrunk on the phone first). */
export function PaymentForm({
  orderId, userId, t, methods, initialMethod, initialTxn,
}: {
  orderId: string;
  userId: string;
  t: Dictionary["pay"];
  methods: PaymentMethod[];
  initialMethod?: PaymentMethod | null;
  initialTxn?: string | null;
}) {
  const router = useRouter();
  const options = methods.length ? methods : [...PAYMENT_METHODS];
  const [method, setMethod] = useState<PaymentMethod>(initialMethod && options.includes(initialMethod) ? initialMethod : options[0]);
  const [txn, setTxn] = useState(initialTxn ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (txn.trim().length < 4) return setError(t.errors.INVALID);
    start(async () => {
      let proofPath: string | null = null;
      if (file) {
        try {
          const supabase = getSupabaseBrowser();
          if (!supabase) throw new Error("no client");
          const { main } = await resizePhoto(file);
          proofPath = `${userId}/${orderId}/proof.${extFor(main.type)}`;
          const { error: upErr } = await supabase.storage
            .from("payment-proofs")
            .upload(proofPath, main.blob, { contentType: main.type, upsert: true });
          if (upErr) throw upErr;
        } catch {
          return setError(t.errors.UPLOAD);
        }
      }
      const res = await submitPayment({ orderId, method, txnId: txn.trim(), proofPath });
      if (!res.ok) return setError(t.errors[res.code]);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <fieldset className="space-y-2">
        <legend className="font-medium">{t.method}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {options.map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-lg border px-3 py-3 text-center font-medium ${
                method === m ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"
              }`}
            >
              <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
              {t.methods[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="font-medium">{t.txn}</span>
        <input type="text" dir="ltr" maxLength={40} autoComplete="off" value={txn} onChange={(e) => setTxn(e.target.value)} className={input} />
        <span className="block text-sm text-stone-500">{t.txnHint}</span>
      </label>
      <label className="block space-y-1">
        <span className="font-medium">{t.proof}</span>
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? t.working : t.submit}
      </button>
    </form>
  );
}
