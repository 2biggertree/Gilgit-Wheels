import Link from "next/link";
import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { assignCheck } from "@/lib/actions/admin";
import { CloseCheckForm } from "@/components/admin/CloseCheckForm";
import { ErrorNote, btnPrimary } from "@/components/admin/parts";

const TABS = [
  ["open", "To do", ["paid", "assigned"]],
  ["done", "Done", ["done"]],
  ["unpaid", "Waiting for payment", ["awaiting_payment"]],
  ["cancelled", "Cancelled", ["cancelled"]],
] as const;

type Person = { full_name: string | null; whatsapp: string | null; phone: string | null; email: string | null } | null;
type Row = {
  id: string;
  kind: "inspection" | "paperwork";
  status: string;
  preferred_date: string;
  contact_time: string;
  note: string | null;
  partner: string | null;
  scheduled_on: string | null;
  result_text: string | null;
  result_files: string[];
  created_at: string;
  paid_at: string | null;
  orders: { ref_code: string; amount_pkr: number } | null;
  profiles: Person;
  listings: { id: string; year: number; variant: string | null; price_pkr: number; makes: { name: string } | null; models: { name: string } | null; towns: { name_en: string } | null; profiles: Person } | null;
};

const SELECT =
  "id, kind, status, preferred_date, contact_time, note, partner, scheduled_on, result_text, result_files, created_at, paid_at, orders(ref_code, amount_pkr), " +
  "profiles!check_requests_user_id_fkey(full_name, whatsapp, phone, email), " +
  "listings(id, year, variant, price_pkr, makes(name), models(name), towns(name_en), profiles!listings_owner_id_fkey(full_name, whatsapp, phone, email))";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const contact = (p: Person) => (p ? [p.full_name, p.whatsapp ?? p.phone ?? p.email].filter(Boolean).join(" · ") : "");

export default async function RequestsPage({ searchParams }: PageProps<"/[locale]/admin/requests">) {
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const tab = TABS.find(([key]) => key === sp.tab) ?? TABS[0];
  const { data } = await supabase!
    .from("check_requests")
    .select(SELECT)
    .in("status", [...tab[2]])
    .order("created_at", { ascending: tab[0] === "open" })
    .limit(100);
  const rows = (data ?? []) as unknown as Row[];
  const returnTo = `/${locale}/admin/requests?tab=${tab[0]}`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <div className="flex flex-wrap gap-2 text-sm">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/${locale}/admin/requests?tab=${key}`} className={`rounded-full px-3 py-1 ${key === tab[0] ? "bg-brand text-white" : "border border-stone-300 bg-white"}`}>{label}</Link>
        ))}
      </div>
      <p className="text-sm text-stone-500">
        Inspection: Rs 3,000 (Rs 2,000 to the mechanic). Paperwork check: Rs 1,500, done by staff. Assign a partner, then record the result with photos or a PDF; the buyer is notified at each step and only they can read the result.
      </p>
      {rows.length === 0 && <p className="text-stone-500">Nothing here.</p>}
      <ul className="space-y-3">
        {rows.map((r) => {
          const l = r.listings;
          const title = l ? [l.makes?.name, l.models?.name, l.variant, l.year].filter(Boolean).join(" ") : "ad";
          return (
            <li key={r.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{r.kind === "inspection" ? "Inspection" : "Paperwork check"} · <span dir="auto">{title}</span></p>
                  {l && <p className="text-xs text-stone-500">{l.towns?.name_en} · <a href={`/${locale}/listing/${l.id}`} className="text-brand underline">open ad</a></p>}
                </div>
                <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold">{r.status.replace("_", " ")}</span>
              </div>
              <p>Buyer wants <b>{day(r.preferred_date)}</b>, call in the <b>{r.contact_time}</b>{r.note ? <> · <span dir="auto">“{r.note}”</span></> : null}</p>
              <p className="text-xs text-stone-600">Buyer: <span dir="ltr">{contact(r.profiles)}</span></p>
              {l && <p className="text-xs text-stone-600">Seller: <span dir="ltr">{contact(l.profiles)}</span></p>}
              <p className="text-xs text-stone-500">Order {r.orders?.ref_code} · requested {day(r.created_at)}</p>

              {(r.status === "paid" || r.status === "assigned") && (
                <>
                  <form action={assignCheck} className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-2">
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <input type="hidden" name="id" value={r.id} />
                    <label className="min-w-0 flex-1 space-y-0.5 text-xs">Partner
                      <input name="partner" defaultValue={r.partner ?? ""} placeholder={r.kind === "paperwork" ? "Your name" : "Mechanic or workshop"} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" dir="auto" />
                    </label>
                    <label className="space-y-0.5 text-xs">Date
                      <input name="date" type="date" defaultValue={r.scheduled_on ?? ""} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" dir="ltr" />
                    </label>
                    <button type="submit" className={btnPrimary}>{r.status === "assigned" ? "Update" : "Assign"}</button>
                  </form>
                  <details className="border-t border-stone-100 pt-2">
                    <summary className="cursor-pointer font-medium">Record the result and close</summary>
                    <div className="pt-2"><CloseCheckForm id={r.id} /></div>
                  </details>
                </>
              )}
              {r.status === "done" && (
                <div className="space-y-1 rounded-md bg-emerald-50 p-2">
                  <p className="whitespace-pre-line" dir="auto">{r.result_text}</p>
                  <p className="text-xs text-stone-600">{r.partner}{r.result_files.length ? ` · ${r.result_files.length} file(s)` : ""}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
