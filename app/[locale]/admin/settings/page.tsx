import { getLocale } from "../../dictionaries";
import { requireAdmin } from "@/lib/staff";
import { createSupabaseServer } from "@/lib/supabase/server";
import { saveProduct, saveSettings } from "@/lib/actions/admin";
import { ErrorNote, btnPrimary } from "@/components/admin/parts";
import { parseAccounts } from "@/lib/plans";

const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

function Field({ label, name, value, type = "text", hint }: { label: string; name: string; value: string | number; type?: string; hint?: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      <input name={name} type={type} defaultValue={value} className={field} dir="auto" />
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/[locale]/admin/settings">) {
  await requireAdmin();
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const [{ data: settings }, { data: products }] = await Promise.all([
    supabase!.from("settings").select("key, value"),
    supabase!.from("products").select("code, name_en, price_pkr, duration_days, listing_limit").order("sort"),
  ]);
  const get = (key: string) => settings?.find((s) => s.key === key)?.value;
  const accounts = parseAccounts(get("payment_accounts"));
  const returnTo = `/${locale}/admin/settings`;

  return (
    <section className="space-y-5">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />

      <form action={saveSettings} className="space-y-4 rounded-lg border border-stone-200 bg-white p-4">
        <input type="hidden" name="returnTo" value={returnTo} />
        <h2 className="font-semibold">Where buyers send the money</h2>
        <p className="text-sm text-stone-500">Shown on the payment page. Leave a method empty to hide it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="JazzCash account title" name="jc_title" value={accounts.jazzcash.title} />
          <Field label="JazzCash number" name="jc_number" value={accounts.jazzcash.number} />
          <Field label="Easypaisa account title" name="ep_title" value={accounts.easypaisa.title} />
          <Field label="Easypaisa number" name="ep_number" value={accounts.easypaisa.number} />
          <Field label="Bank name" name="bank_bank" value={accounts.bank.bank} />
          <Field label="Bank account title" name="bank_title" value={accounts.bank.title} />
          <Field label="Bank account number or IBAN" name="bank_number" value={accounts.bank.number} />
        </div>
        <h2 className="pt-2 font-semibold">Limits</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Free active ads per seller" name="free_ad_limit" type="number" value={Number(get("free_ad_limit") ?? 3)} hint="Also the limit for a dealer without a plan." />
          <Field label="Hours to pay an order" name="order_expiry_hours" type="number" value={Number(get("order_expiry_hours") ?? 48)} />
        </div>
        <button type="submit" className={btnPrimary}>Save settings</button>
      </form>

      <div className="space-y-3">
        <h2 className="font-semibold">Dealer plans</h2>
        <p className="text-sm text-stone-500">New prices apply to new orders only. Orders already created keep their price.</p>
        {(products ?? []).map((p) => (
          <form key={p.code} action={saveProduct} className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
            <input type="hidden" name="returnTo" value={returnTo} />
            <input type="hidden" name="code" value={p.code} />
            <h3 className="font-semibold">{p.name_en}</h3>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Price (Rs)" name="price_pkr" type="number" value={p.price_pkr} />
              <Field label="Days" name="duration_days" type="number" value={p.duration_days} />
              <Field label="Active ads" name="listing_limit" type="number" value={p.listing_limit ?? 1} />
            </div>
            <button type="submit" className={btnPrimary}>Save {p.name_en}</button>
          </form>
        ))}
      </div>
    </section>
  );
}
