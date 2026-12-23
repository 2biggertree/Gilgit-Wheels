import Link from "next/link";
import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { resolveReport } from "@/lib/actions/admin";
import { ActionButton, ErrorNote, btnDanger, btnPlain } from "@/components/admin/parts";

type Report = {
  id: string;
  reason: string;
  details: string | null;
  created_at: string;
  listing_id: string;
  listings: { status: string; year: number; makes: { name: string } | null; models: { name: string } | null } | null;
};

export default async function ReportsPage({ searchParams }: PageProps<"/[locale]/admin/reports">) {
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const { data } = await supabase!
    .from("reports")
    .select("id, reason, details, created_at, listing_id, listings(status, year, makes(name), models(name))")
    .eq("status", "open")
    .order("created_at");
  const rows = (data ?? []) as unknown as Report[];
  const returnTo = `/${locale}/admin/reports`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <h2 className="font-semibold">Open reports ({rows.length})</h2>
      <p className="text-sm text-stone-500">Three open reports hide an ad automatically. Dismiss all of its reports to put it back; upholding any one keeps it hidden.</p>
      {rows.length === 0 && <p className="text-stone-500">No open reports.</p>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <p>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{r.reason}</span>{" "}
              <Link href={`/${locale}/listing/${r.listing_id}`} target="_blank" className="font-semibold underline">
                {[r.listings?.makes?.name, r.listings?.models?.name, r.listings?.year].filter(Boolean).join(" ")}
              </Link>{" "}
              <span className="text-stone-500">({r.listings?.status})</span>
            </p>
            {r.details && <p className="whitespace-pre-line text-stone-700" dir="auto">{r.details}</p>}
            <p className="text-xs text-stone-400">{new Date(r.created_at).toLocaleString("en-PK")}</p>
            <div className="flex flex-wrap gap-2">
              <ActionButton action={resolveReport} fields={{ id: r.id, status: "actioned", hideListing: r.listing_id }} returnTo={returnTo} className={btnDanger}>
                Hide ad and close
              </ActionButton>
              <ActionButton action={resolveReport} fields={{ id: r.id, status: "actioned" }} returnTo={returnTo} className={btnPlain}>
                Mark handled
              </ActionButton>
              <ActionButton action={resolveReport} fields={{ id: r.id, status: "dismissed" }} returnTo={returnTo} className={btnPlain}>
                Dismiss
              </ActionButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
