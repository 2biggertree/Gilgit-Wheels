import { getLocale } from "../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setListingStatus } from "@/lib/actions/admin";
import { ActionButton, AdminListingRow, ErrorNote, LISTING_SELECT, btnDanger, btnPrimary, type AdminListing } from "@/components/admin/parts";

export default async function QueuePage({ searchParams }: PageProps<"/[locale]/admin">) {
  const [{ error }, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const { data } = await supabase!
    .from("listings")
    .select(LISTING_SELECT)
    .eq("status", "pending")
    .order("created_at");
  const rows = (data ?? []) as unknown as AdminListing[];
  const returnTo = `/${locale}/admin`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof error === "string" ? error : undefined} />
      <h2 className="font-semibold">Waiting for review ({rows.length})</h2>
      {rows.length === 0 && <p className="text-stone-500">Nothing waiting. 🎉</p>}
      <ul className="space-y-3">
        {rows.map((l) => (
          <AdminListingRow key={l.id} l={l} locale={locale}>
            <ActionButton action={setListingStatus} fields={{ id: l.id, status: "live" }} returnTo={returnTo} className={btnPrimary}>
              Approve
            </ActionButton>
            <ActionButton action={setListingStatus} fields={{ id: l.id, status: "hidden" }} returnTo={returnTo} className={btnDanger}>
              Reject (hide)
            </ActionButton>
          </AdminListingRow>
        ))}
      </ul>
    </section>
  );
}
