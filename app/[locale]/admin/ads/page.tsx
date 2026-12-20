import Link from "next/link";
import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setListingStatus } from "@/lib/actions/admin";
import { ActionButton, AdminListingRow, ErrorNote, LISTING_SELECT, btnDanger, btnPlain, btnPrimary, type AdminListing } from "@/components/admin/parts";

const STATUSES = ["live", "pending", "rejected", "hidden", "expired", "sold", "deleted"] as const;

export default async function AdsPage({ searchParams }: PageProps<"/[locale]/admin/ads">) {
  const sp = await searchParams;
  const locale = await getLocale();
  const status = STATUSES.find((s) => s === sp.status) ?? "live";
  const supabase = await createSupabaseServer();
  const { data } = await supabase!
    .from("listings")
    .select(LISTING_SELECT)
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as AdminListing[];
  const returnTo = `/${locale}/admin/ads?status=${status}`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <div className="flex flex-wrap gap-1 text-sm">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/${locale}/admin/ads?status=${s}`}
            className={`rounded-full px-3 py-1 ${s === status ? "bg-brand text-white" : "border border-stone-300 bg-white"}`}
          >
            {s}
          </Link>
        ))}
      </div>
      <p className="text-sm text-stone-500">{rows.length} {status} ads (latest 100)</p>
      <ul className="space-y-3">
        {rows.map((l) => (
          <AdminListingRow key={l.id} l={l} locale={locale}>
            {l.status !== "live" && l.status !== "deleted" && l.fee_status !== "unpaid" && (
              <ActionButton action={setListingStatus} fields={{ id: l.id, status: "live" }} returnTo={returnTo} className={btnPrimary}>
                Make live
              </ActionButton>
            )}
            {l.status === "live" && (
              <ActionButton action={setListingStatus} fields={{ id: l.id, status: "hidden" }} returnTo={returnTo} className={btnPlain}>
                Hide
              </ActionButton>
            )}
            {l.status !== "deleted" && (
              <ActionButton action={setListingStatus} fields={{ id: l.id, status: "deleted" }} returnTo={returnTo} className={btnDanger}>
                Delete
              </ActionButton>
            )}
          </AdminListingRow>
        ))}
      </ul>
    </section>
  );
}
