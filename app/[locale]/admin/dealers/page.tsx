import { getLocale } from "../../dictionaries";
import { requireAdmin } from "@/lib/staff";
import { getReferenceData } from "@/lib/data";
import { createSupabaseServer } from "@/lib/supabase/server";
import { createDealer, setDealerVerified } from "@/lib/actions/admin";
import { ActionButton, ErrorNote, btnPlain, btnPrimary } from "@/components/admin/parts";

type Dealer = { id: string; slug: string; name: string; verified: boolean; whatsapp: string; profiles: { email: string | null } | null };

const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

export default async function DealersPage({ searchParams }: PageProps<"/[locale]/admin/dealers">) {
  await requireAdmin();
  const [sp, locale, supabase, ref] = await Promise.all([searchParams, getLocale(), createSupabaseServer(), getReferenceData()]);
  const { data } = await supabase!
    .from("dealers")
    .select("id, slug, name, verified, whatsapp, profiles!dealers_owner_id_fkey(email)")
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as Dealer[];
  const returnTo = `/${locale}/admin/dealers`;

  return (
    <section className="space-y-4">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <h2 className="font-semibold">Dealers ({rows.length})</h2>
      <ul className="space-y-2">
        {rows.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium" dir="auto">
                {d.name} {d.verified && <span className="text-brand">✓ verified</span>}
              </p>
              <p className="truncate text-xs text-stone-500" dir="ltr">/{d.slug} · {d.profiles?.email} · {d.whatsapp}</p>
            </div>
            <ActionButton action={setDealerVerified} fields={{ id: d.id, verified: String(!d.verified) }} returnTo={returnTo} className={d.verified ? btnPlain : btnPrimary}>
              {d.verified ? "Remove badge" : "Verify"}
            </ActionButton>
          </li>
        ))}
      </ul>

      <form action={createDealer} className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <h3 className="font-semibold">Add a dealer</h3>
        <p className="text-sm text-stone-500">The dealer must have signed up first. Verified dealers&apos; ads go live without review.</p>
        <input type="hidden" name="returnTo" value={returnTo} />
        <input name="email" type="email" required placeholder="Owner's account email" className={field} dir="ltr" />
        <input name="name" required minLength={2} maxLength={80} placeholder="Dealership name" className={field} dir="auto" />
        <input name="slug" required pattern="[a-z0-9\-]{3,60}" placeholder="web-address, e.g. karakoram-motors" className={field} dir="ltr" />
        <select name="town_id" required className={field} defaultValue="">
          <option value="" disabled>Town</option>
          {ref.towns.map((t) => <option key={t.id} value={t.id}>{t.name_en}</option>)}
        </select>
        <input name="whatsapp" required inputMode="tel" placeholder="WhatsApp number, e.g. 0345 1234567" className={field} dir="ltr" />
        <button type="submit" className={btnPrimary}>Create dealer</button>
      </form>
    </section>
  );
}
