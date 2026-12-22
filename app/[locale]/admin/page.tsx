import { getLocale } from "../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { ErrorNote } from "@/components/admin/parts";
import { ReviewCard, type ReviewListing } from "@/components/admin/ReviewCard";
import { DashboardCounts, type Dashboard } from "@/components/admin/DashboardCounts";
import { ReviewKeys } from "@/components/admin/ReviewKeys";
import type { ReviewInfo } from "@/lib/review";

const REVIEW_SELECT =
  "id, owner_id, dealer_id, year, variant, mileage_km, engine_cc, fuel, transmission, body_type, colour, drive, price_pkr, negotiable, " +
  "paperwork_status, registration_area, chassis_no, description, created_at, " +
  "makes(name), models(name), towns(name_en), dealers!listings_dealer_id_fkey(name, verified), " +
  "profiles!listings_owner_id_fkey(email, whatsapp, phone, banned), listing_photos(path, thumb_path, position)";

export default async function QueuePage({ searchParams }: PageProps<"/[locale]/admin">) {
  const [{ error }, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const [{ data }, { data: plans }, { data: dash }] = await Promise.all([
    supabase!.from("listings").select(REVIEW_SELECT).eq("status", "pending").neq("fee_status", "unpaid").order("created_at"),
    supabase!.from("active_dealers").select("dealer_id"),
    supabase!.rpc("admin_dashboard"),
  ]);
  const planDealers = new Set((plans ?? []).map((p) => p.dealer_id as string));
  const waiting = (data ?? []) as unknown as (ReviewListing & { dealer_id: string | null })[];
  // Oldest first, dealers with a running plan ahead of everyone else.
  const rows = [...waiting].sort(
    (a, b) =>
      Number(planDealers.has(b.dealer_id ?? "")) - Number(planDealers.has(a.dealer_id ?? "")) ||
      a.created_at.localeCompare(b.created_at),
  );
  const infos = await Promise.all(
    rows.map(async (l) => {
      const { data: info } = await supabase!.rpc("listing_review_info", { p_id: l.id });
      return (info ?? null) as ReviewInfo | null;
    }),
  );
  const returnTo = `/${locale}/admin`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof error === "string" ? error : undefined} />
      {dash && <DashboardCounts d={dash as unknown as Dashboard} locale={locale} />}
      <ReviewKeys />
      <h2 className="font-semibold">Waiting for review ({rows.length})</h2>
      {rows.length > 0 && (
        <p className="hidden text-xs text-stone-500 sm:block">
          Keys: <kbd>J</kbd>/<kbd>K</kbd> next or previous ad · <kbd>A</kbd> approve · <kbd>R</kbd> choose a reason to reject, then <kbd>Enter</kbd>
        </p>
      )}
      {rows.length === 0 && <p className="text-stone-500">Nothing waiting. 🎉</p>}
      <ul className="space-y-3">
        {rows.map((l, i) => (
          <ReviewCard key={l.id} l={l} info={infos[i]} planDealer={planDealers.has(l.dealer_id ?? "")} locale={locale} returnTo={returnTo} />
        ))}
      </ul>
    </section>
  );
}
