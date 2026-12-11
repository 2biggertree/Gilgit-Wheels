import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { flagChassis, unflagChassis } from "@/lib/actions/admin";
import { ActionButton, ErrorNote, btnPlain, btnPrimary } from "@/components/admin/parts";

const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

export default async function ChassisPage({ searchParams }: PageProps<"/[locale]/admin/chassis">) {
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const { data } = await supabase!.from("flagged_chassis").select("chassis_no, note, created_at").order("created_at", { ascending: false });
  const rows = data ?? [];
  const returnTo = `/${locale}/admin/chassis`;

  return (
    <section className="space-y-4">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <p className="text-sm text-stone-600">Ads using a flagged chassis number are refused when posted (stolen or disputed vehicles).</p>
      <form action={flagChassis} className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <input type="hidden" name="returnTo" value={returnTo} />
        <input name="chassis" required placeholder="Chassis number" className={`${field} font-mono`} dir="ltr" />
        <input name="note" placeholder="Note (why it is flagged)" maxLength={300} className={field} dir="auto" />
        <button type="submit" className={btnPrimary}>Flag chassis</button>
      </form>
      <ul className="space-y-2">
        {rows.map((c) => (
          <li key={c.chassis_no} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="min-w-0">
              <p className="font-mono font-medium" dir="ltr">{c.chassis_no}</p>
              {c.note && <p className="text-xs text-stone-500" dir="auto">{c.note}</p>}
            </div>
            <ActionButton action={unflagChassis} fields={{ chassis: c.chassis_no }} returnTo={returnTo} className={btnPlain}>Remove</ActionButton>
          </li>
        ))}
        {rows.length === 0 && <li className="text-stone-500">No flagged chassis numbers.</li>}
      </ul>
    </section>
  );
}
