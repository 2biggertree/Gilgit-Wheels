import { getLocale } from "../../dictionaries";
import { requireAdmin } from "@/lib/staff";
import { createSupabaseServer } from "@/lib/supabase/server";
import { confirmOrder, refundOrder, rejectOrder } from "@/lib/actions/admin";
import { ActionButton, ErrorNote, btnDanger, btnPlain, btnPrimary } from "@/components/admin/parts";
import { formatRupees } from "@/lib/format";

type Row = {
  id: string;
  ref_code: string;
  product_code: string;
  listing_id: string | null;
  amount_pkr: number;
  status: string;
  method: string | null;
  txn_id: string | null;
  proof_path: string | null;
  note: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  profiles: { full_name: string | null; email: string | null; whatsapp: string | null } | null;
  dealers: { name: string } | null;
};

const SELECT =
  "id, ref_code, product_code, listing_id, amount_pkr, status, method, txn_id, proof_path, note, submitted_at, decided_at, " +
  "profiles!orders_user_id_fkey(full_name, email, whatsapp), dealers!orders_dealer_id_fkey(name)";

const METHOD: Record<string, string> = { jazzcash: "JazzCash", easypaisa: "Easypaisa", bank: "Bank transfer" };
const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

export default async function PaymentsPage({ searchParams }: PageProps<"/[locale]/admin/payments">) {
  await requireAdmin();
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const [{ data: waiting }, { data: recent }] = await Promise.all([
    supabase!.from("orders").select(SELECT).eq("status", "submitted").order("submitted_at"),
    supabase!.from("orders").select(SELECT).in("status", ["confirmed", "rejected", "refunded"]).order("decided_at", { ascending: false }).limit(30),
  ]);
  const queue = (waiting ?? []) as unknown as Row[];
  const done = (recent ?? []) as unknown as Row[];

  // Screenshots sit in a private bucket: each gets a short-lived link.
  const links = new Map<string, string>();
  await Promise.all(
    [...queue, ...done].filter((o) => o.proof_path).map(async (o) => {
      const { data } = await supabase!.storage.from("payment-proofs").createSignedUrl(o.proof_path!, 900);
      if (data?.signedUrl) links.set(o.id, data.signedUrl);
    }),
  );
  const returnTo = `/${locale}/admin/payments`;

  const who = (o: Row) => (
    <>
      <p className="font-medium" dir="auto">{o.dealers?.name ?? o.profiles?.full_name ?? "?"}</p>
      <p className="text-xs text-stone-500" dir="ltr">{o.profiles?.email} · {o.profiles?.whatsapp}</p>
    </>
  );

  return (
    <section className="space-y-4">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <h2 className="font-semibold">Waiting to be checked ({queue.length})</h2>
      <p className="text-sm text-stone-500">Check the amount and the reference code in the JazzCash, Easypaisa or bank statement, then confirm. Confirming starts the plan or promotion at once.</p>
      {queue.length === 0 && <p className="text-stone-500">Nothing waiting. 🎉</p>}
      <ul className="space-y-3">
        {queue.map((o) => (
          <li key={o.id} className="space-y-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="flex justify-between gap-3">
              <div className="min-w-0">{who(o)}</div>
              <div className="text-end">
                <p className="text-base font-bold" dir="ltr">{formatRupees(o.amount_pkr)}</p>
                <p className="text-xs text-stone-500">{o.product_code}{o.listing_id && <> · <a href={`/${locale}/listing/${o.listing_id}`} className="text-brand underline">ad</a></>}</p>
              </div>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <dt className="text-stone-500">Reference</dt><dd className="font-mono font-semibold" dir="ltr">{o.ref_code}</dd>
              <dt className="text-stone-500">Method</dt><dd>{o.method ? METHOD[o.method] : ""}</dd>
              <dt className="text-stone-500">Transaction ID</dt><dd className="font-mono" dir="ltr">{o.txn_id}</dd>
              <dt className="text-stone-500">Sent</dt><dd>{when(o.submitted_at)}</dd>
            </dl>
            {links.get(o.id) && (
              <a href={links.get(o.id)} target="_blank" rel="noreferrer" className="inline-block text-brand underline">View screenshot</a>
            )}
            <div className="flex flex-wrap items-start gap-2">
              <ActionButton action={confirmOrder} fields={{ id: o.id }} returnTo={returnTo} className={btnPrimary}>Confirm payment</ActionButton>
              <form action={rejectOrder} className="flex min-w-0 flex-1 gap-2">
                <input type="hidden" name="returnTo" value={returnTo} />
                <input type="hidden" name="id" value={o.id} />
                <input name="reason" required minLength={3} maxLength={300} placeholder="Reason, e.g. amount is wrong" className={field} />
                <button type="submit" className={btnDanger}>Reject</button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <h2 className="pt-2 font-semibold">Recent decisions</h2>
      <ul className="space-y-2">
        {done.map((o) => (
          <li key={o.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="flex justify-between gap-3">
              <div className="min-w-0">{who(o)}</div>
              <div className="text-end">
                <p className="font-bold" dir="ltr">{formatRupees(o.amount_pkr)}</p>
                <p className="text-xs text-stone-500">{o.status} · {when(o.decided_at)}</p>
              </div>
            </div>
            <p className="text-xs text-stone-500">
              <span className="font-mono" dir="ltr">{o.ref_code}</span> · {o.product_code}
              {o.txn_id && <> · <span className="font-mono" dir="ltr">{o.txn_id}</span></>}
              {o.note && <> · {o.note}</>}
              {links.get(o.id) && <> · <a href={links.get(o.id)} target="_blank" rel="noreferrer" className="text-brand underline">screenshot</a></>}
            </p>
            {o.status === "confirmed" && (
              <form action={refundOrder} className="flex gap-2">
                <input type="hidden" name="returnTo" value={returnTo} />
                <input type="hidden" name="id" value={o.id} />
                <input name="note" maxLength={300} placeholder="Refund note (optional)" className={field} />
                <button type="submit" className={btnPlain} formNoValidate>Refund and end plan</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
