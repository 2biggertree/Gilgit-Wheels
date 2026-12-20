import { getLocale } from "../../dictionaries";
import { requireAdmin } from "@/lib/staff";
import { createSupabaseServer } from "@/lib/supabase/server";
import { saveProduct, saveSettings } from "@/lib/actions/admin";
import { ErrorNote, btnPrimary } from "@/components/admin/parts";
import { MAX_ACCOUNTS, parseAccounts } from "@/lib/plans";
import { parseTiers } from "@/lib/fees";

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
    supabase!.from("products").select("code, name_en, price_pkr, duration_days, listing_limit").neq("kind", "listing_fee").order("sort"),
  ]);
  const get = (key: string) => settings?.find((s) => s.key === key)?.value;
  const accounts = parseAccounts(get("payment_accounts"));
  const slots = [...accounts, ...Array.from({ length: 2 }, () => ({ name: "", title: "", number: "" }))].slice(0, MAX_ACCOUNTS);
  const tiers = parseTiers(get("ad_fee_tiers"));
  const returnTo = `/${locale}/admin/settings`;

  return (
    <section className="space-y-5">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />

      <form action={saveSettings} className="space-y-4 rounded-lg border border-stone-200 bg-white p-4">
        <input type="hidden" name="returnTo" value={returnTo} />
        <h2 className="font-semibold">Where buyers send the money</h2>
        <p className="text-sm text-stone-500">
          Shown on the payment page, in this order. Name is what the buyer sees (JazzCash, NayaPay, Habib Metro). To remove an account, clear its name and number. Empty rows below are for new accounts; save to get more rows.
        </p>
        {slots.map((a, i) => (
          <fieldset key={i} className="grid gap-3 rounded-lg border border-stone-200 p-3 sm:grid-cols-3">
            <legend className="px-1 text-sm font-medium text-stone-500">{a.number ? `Account ${i + 1}` : "New account"}</legend>
            <Field label="Name" name={`acc_name_${i}`} value={a.name} />
            <Field label="Account title" name={`acc_title_${i}`} value={a.title} />
            <Field label="Number or IBAN" name={`acc_number_${i}`} value={a.number} />
          </fieldset>
        ))}
        <h2 className="pt-2 font-semibold">Fee for a new ad</h2>
        <p className="text-sm text-stone-500">Every new ad pays by the car&apos;s price (dealers on a running plan and staff pay nothing). Prices are in lac. Existing ads are not affected.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {tiers.map((tier, i) => (
            <div key={i} className="grid grid-cols-2 gap-3 rounded-lg border border-stone-200 p-3">
              {tier.below === null ? (
                <p className="self-end pb-2 text-sm font-medium text-stone-600">Anything higher</p>
              ) : (
                <Field label="Price below (lac)" name={`tier_below_${i}`} type="number" value={tier.below / 100000} />
              )}
              <Field label="Fee (Rs)" name={`tier_fee_${i}`} type="number" value={tier.fee} />
            </div>
          ))}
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
