import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { decideRentalPartner, reviewRentalVehicle } from "@/lib/actions/admin";
import { ErrorNote, btnDanger, btnPlain, btnPrimary } from "@/components/admin/parts";
import { getStaffRole } from "@/lib/staff";
import { formatRupees, photoUrl } from "@/lib/format";

type Person = { full_name: string | null; whatsapp: string | null; phone: string | null; email: string | null } | null;
type Partner = {
  id: string; kind: string; business_name: string; status: string; cnic_checked: boolean; commission_pct: number; flags: number; note: string | null; created_at: string;
  profiles: Person; rental_listings: { id: string }[];
};
type Vehicle = {
  id: string; year: number; vehicle_type: string; seats: number; driver_mode: string; price_per_day: number; paperwork_status: string; status: string; created_at: string;
  makes: { name: string } | null; models: { name: string } | null; rental_partners: { business_name: string } | null; rental_photos: { thumb_path: string; position: number }[];
};
type Booking = {
  id: string; from_date: string; to_date: string; total_pkr: number; fee_pkr: number; status: string; refund_due: boolean; order_id: string | null; cancelled_by: string | null;
  rental_listings: { year: number; makes: { name: string } | null; models: { name: string } | null } | null;
};

const contact = (p: Person) => (p ? [p.full_name, p.whatsapp ?? p.phone ?? p.email].filter(Boolean).join(" · ") : "");
const field = "rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm";

export default async function AdminRentalsPage({ searchParams }: PageProps<"/[locale]/admin/rentals">) {
  const [{ error }, locale, supabase, role] = await Promise.all([searchParams, getLocale(), createSupabaseServer(), getStaffRole()]);
  const returnTo = `/${locale}/admin/rentals`;
  const [{ data: partners }, { data: waiting }, { data: bookings }] = await Promise.all([
    supabase!.from("rental_partners").select("id, kind, business_name, status, cnic_checked, commission_pct, flags, note, created_at, profiles!rental_partners_user_id_fkey(full_name, whatsapp, phone, email), rental_listings(id)").order("created_at", { ascending: false }),
    supabase!.from("rental_listings").select("id, year, vehicle_type, seats, driver_mode, price_per_day, paperwork_status, status, created_at, makes(name), models(name), rental_partners(business_name), rental_photos(thumb_path, position)").eq("status", "pending").order("created_at"),
    supabase!.from("rental_bookings").select("id, from_date, to_date, total_pkr, fee_pkr, status, refund_due, order_id, cancelled_by, rental_listings(year, makes(name), models(name))").order("created_at", { ascending: false }).limit(40),
  ]);
  const ps = (partners ?? []) as unknown as Partner[];
  const vs = (waiting ?? []) as unknown as Vehicle[];
  const bs = (bookings ?? []) as unknown as Booking[];
  const refunds = bs.filter((b) => b.refund_due);
  const orderIds = refunds.map((b) => b.order_id).filter(Boolean) as string[];
  const { data: orders } = orderIds.length ? await supabase!.from("orders").select("id, ref_code").in("id", orderIds) : { data: [] };
  const ref = new Map((orders ?? []).map((o) => [o.id as string, o.ref_code as string]));
  const title = (b: Booking["rental_listings"]) => (b ? `${b.makes?.name ?? ""} ${b.models?.name ?? ""} ${b.year}` : "");
  const isAdmin = role === "admin";

  return (
    <div className="space-y-6">
      <ErrorNote error={typeof error === "string" ? error : undefined} />

      {refunds.length > 0 && (
        <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <h2 className="font-semibold">Booking fees to refund ({refunds.length})</h2>
          <p className="text-sm">Send the money back, then press Refund on the order in Payments (it marks the fee refunded).</p>
          <ul className="space-y-1 text-sm">
            {refunds.map((b) => (
              <li key={b.id}>{title(b.rental_listings)} · {formatRupees(b.fee_pkr)} · cancelled by {b.cancelled_by} · order <span className="font-mono">{b.order_id ? ref.get(b.order_id) ?? b.order_id : "?"}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Vehicles waiting for review ({vs.length})</h2>
        {vs.length === 0 && <p className="text-stone-500">Nothing waiting.</p>}
        <ul className="space-y-3">
          {vs.map((v) => (
            <li key={v.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
              <div className="flex gap-2 overflow-x-auto">
                {[...v.rental_photos].sort((a, b) => a.position - b.position).map((p) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p.thumb_path} src={photoUrl(p.thumb_path)} alt="" className="h-20 w-28 shrink-0 rounded object-cover" />
                ))}
              </div>
              <p className="font-medium">{v.makes?.name} {v.models?.name} {v.year} · {v.vehicle_type} · {v.seats} seats · {v.driver_mode} · {formatRupees(v.price_per_day)}/day</p>
              <p className="text-sm text-stone-600">{v.rental_partners?.business_name} · paperwork: {v.paperwork_status}</p>
              <form action={reviewRentalVehicle} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={v.id} />
                <input type="hidden" name="returnTo" value={returnTo} />
                <input name="note" placeholder="Reason (needed to reject)" maxLength={300} className={`${field} min-w-0 flex-1`} />
                <button name="decision" value="approve" className={btnPrimary}>Approve</button>
                <button name="decision" value="reject" className={btnDanger}>Reject</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Partners ({ps.length})</h2>
        {!isAdmin && <p className="text-sm text-stone-500">Only admins decide partners.</p>}
        <ul className="space-y-3">
          {ps.map((p) => (
            <li key={p.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
              <p className="font-medium">{p.business_name} <span className="text-sm text-stone-600">({p.kind}) · {p.status} · {p.rental_listings.length} vehicles · flags {p.flags}</span></p>
              <p className="text-sm text-stone-600">{contact(p.profiles)}</p>
              {isAdmin && (
                <form action={decideRentalPartner} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <label className="text-sm">Status<select name="status" defaultValue={p.status} className={`${field} ms-1`}>
                    {["pending", "approved", "rejected", "suspended"].map((s) => <option key={s}>{s}</option>)}</select></label>
                  <label className="text-sm">Commission %<input name="commission" type="number" step="0.5" min={0} max={50} defaultValue={String(p.commission_pct)} className={`${field} ms-1 w-20`} /></label>
                  <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="cnic" defaultChecked={p.cnic_checked} /> CNIC and papers checked</label>
                  <input name="note" placeholder="Note to the partner" defaultValue={p.note ?? ""} maxLength={300} className={`${field} min-w-0 flex-1`} />
                  <button className={btnPlain}>Save</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Recent bookings</h2>
        {bs.length === 0 && <p className="text-stone-500">None yet.</p>}
        <ul className="space-y-1 text-sm">
          {bs.map((b) => (
            <li key={b.id}>{title(b.rental_listings)} · {b.from_date} to {b.to_date} · {formatRupees(b.total_pkr)} (fee {formatRupees(b.fee_pkr)}) · <b>{b.status}</b>{b.refund_due ? " · refund due" : ""}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
