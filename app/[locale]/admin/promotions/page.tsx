import { getLocale } from "../../dictionaries";
import { requireAdmin } from "@/lib/staff";
import { createSupabaseServer } from "@/lib/supabase/server";
import { markServiceDone } from "@/lib/actions/admin";
import { ErrorNote, btnPrimary } from "@/components/admin/parts";

type Request = {
  id: string;
  listing_id: string;
  created_at: string;
  orders: { ref_code: string; profiles: { full_name: string | null; whatsapp: string | null } | null } | null;
  listings: { year: number; variant: string | null; makes: { name: string } | null; models: { name: string } | null } | null;
};
type Running = { kind: string; starts_at: string; ends_at: string; paused_at: string | null; listing_id: string };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const adName = (l: Request["listings"]) => (l ? [l.makes?.name, l.models?.name, l.variant, l.year].filter(Boolean).join(" ") : "ad");

export default async function PromotionsPage({ searchParams }: PageProps<"/[locale]/admin/promotions">) {
  await requireAdmin();
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const [{ data: queue }, { data: running }] = await Promise.all([
    supabase!
      .from("service_requests")
      .select("id, listing_id, created_at, orders(ref_code, profiles!orders_user_id_fkey(full_name, whatsapp)), listings(year, variant, makes(name), models(name))")
      .eq("status", "queued")
      .order("created_at"),
    supabase!.from("promotions").select("kind, starts_at, ends_at, paused_at, listing_id").gt("ends_at", new Date().toISOString()).order("ends_at"),
  ]);
  const requests = (queue ?? []) as unknown as Request[];
  const promos = (running ?? []) as Running[];
  const returnTo = `/${locale}/admin/promotions`;

  return (
    <section className="space-y-4">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <h2 className="font-semibold">Instagram posts to make ({requests.length})</h2>
      <p className="text-sm text-stone-500">Post the car (post plus story) within 3 days of payment, with a link back to the ad, then paste the post\u2019s link and tap Posted. The seller is notified with the link.</p>
      {requests.length === 0 && <p className="text-stone-500">Nothing queued.</p>}
      <ul className="space-y-2">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium" dir="auto">{adName(r.listings)}</p>
              <p className="text-xs text-stone-500">
                {r.orders?.profiles?.full_name} · <span dir="ltr">{r.orders?.profiles?.whatsapp}</span> · paid {when(r.created_at)} ·{" "}
                <a href={`/${locale}/listing/${r.listing_id}`} className="text-brand underline">open ad</a>
              </p>
            </div>
            <form action={markServiceDone} className="flex w-full flex-wrap gap-2 sm:w-auto">
              <input type="hidden" name="returnTo" value={returnTo} />
              <input type="hidden" name="id" value={r.id} />
              <input name="url" type="url" required dir="ltr" placeholder="https://www.instagram.com/p/..." className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 sm:w-64" />
              <button type="submit" className={btnPrimary}>Posted</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="pt-2 font-semibold">Running and upcoming promotions ({promos.length})</h2>
      <ul className="space-y-1 text-sm">
        {promos.map((p, i) => (
          <li key={i} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
            <span className="font-medium">{p.kind === "featured" ? "Featured" : "Top placement"}</span> · {when(p.starts_at)} to {when(p.ends_at)}
            {p.paused_at && <span className="text-amber-800"> · paused (ad not live)</span>} ·{" "}
            <a href={`/${locale}/listing/${p.listing_id}`} className="text-brand underline">ad</a>
          </li>
        ))}
        {promos.length === 0 && <li className="text-stone-500">None.</li>}
      </ul>
    </section>
  );
}
