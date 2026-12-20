import Link from "next/link";
import { approveListing, rejectListing } from "@/lib/actions/admin";
import { formatPrice, formatRupees, photoUrl } from "@/lib/format";
import { REVIEW_REASONS, type ReviewInfo } from "@/lib/review";
import type { Locale } from "@/lib/i18n";
import { btnDanger, btnPrimary } from "./parts";

export type ReviewListing = {
  id: string;
  year: number;
  variant: string | null;
  mileage_km: number | null;
  engine_cc: number | null;
  fuel: string;
  transmission: string;
  body_type: string;
  colour: string | null;
  drive: string;
  price_pkr: number;
  negotiable: boolean;
  paperwork_status: string;
  registration_area: string;
  chassis_no: string | null;
  description: string | null;
  created_at: string;
  makes: { name: string } | null;
  models: { name: string } | null;
  towns: { name_en: string } | null;
  dealers: { name: string; verified: boolean } | null;
  profiles: { email: string | null; whatsapp: string | null; phone: string | null; banned: boolean } | null;
  listing_photos: { path: string; thumb_path: string; position: number }[];
};

const input = "w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm";
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Match({ m, locale, extra }: { m: { id: string; status: string; created_at: string; same_owner: boolean; title: string }; locale: Locale; extra?: string }) {
  const open = m.status === "live" || m.status === "sold";
  const label = `${m.title} · ${m.status} · ${when(m.created_at)}${m.same_owner ? " · same seller" : " · DIFFERENT seller"}${extra ?? ""}`;
  return <li>{open ? <Link href={`/${locale}/listing/${m.id}`} target="_blank" className="underline">{label}</Link> : label}</li>;
}

/** One waiting ad with everything a moderator needs: photos, fields, seller record, warnings and the decision. */
export function ReviewCard({
  l, info, planDealer, locale, returnTo,
}: {
  l: ReviewListing;
  info: ReviewInfo | null;
  planDealer: boolean;
  locale: Locale;
  returnTo: string;
}) {
  const title = [l.makes?.name, l.models?.name, l.variant, l.year].filter(Boolean).join(" ");
  const photos = [...l.listing_photos].sort((a, b) => a.position - b.position);
  const s = info?.seller;
  const history = s ? Object.entries(s.ads).map(([k, n]) => `${n} ${k}`).join(", ") : "";
  const specs: [string, string | number | null][] = [
    ["Price", `${formatPrice(l.price_pkr, locale)} (${formatRupees(l.price_pkr)})${l.negotiable ? ", negotiable" : ""}`],
    ["Town", l.towns?.name_en ?? null],
    ["Paperwork", l.paperwork_status],
    ["Registered in", l.registration_area],
    ["Chassis", l.chassis_no],
    ["Fuel / gearbox", `${l.fuel} / ${l.transmission}`],
    ["Body / drive", `${l.body_type} / ${l.drive}`],
  ];
  return (
    <li data-review tabIndex={-1} className="space-y-3 rounded-lg border border-stone-200 bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-brand">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold" dir="auto">{title}</h3>
        <p className="text-xs text-stone-500">
          {planDealer && <span className="me-1 rounded bg-amber-200 px-1.5 py-0.5 font-semibold text-amber-950">Plan dealer</span>}
          {l.dealers?.verified && <span className="me-1 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-900">Verified dealer</span>}
          sent {new Date(l.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </div>

      {((info?.chassis.length ?? 0) > 0 || (info?.photos.length ?? 0) > 0) && (
        <div role="alert" className="space-y-2 rounded-md border border-red-300 bg-red-50 p-2 text-red-900">
          {info!.chassis.length > 0 && (
            <div>
              <p className="font-semibold">Same chassis number on other ads</p>
              <ul className="list-inside list-disc">{info!.chassis.map((m) => <Match key={m.id} m={m} locale={locale} />)}</ul>
            </div>
          )}
          {info!.photos.length > 0 && (
            <div>
              <p className="font-semibold">Photos that look like photos on other ads</p>
              <ul className="list-inside list-disc">{info!.photos.map((m) => <Match key={m.id} m={m} locale={locale} extra={m.distance === 0 ? " · identical" : ` · very similar (${m.distance}/64)`} />)}</ul>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <a key={p.path} href={photoUrl(p.path)} target="_blank" rel="noreferrer" className="block w-24 overflow-hidden rounded bg-stone-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(p.thumb_path)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
          </a>
        ))}
        {photos.length === 0 && <p className="text-red-700">No photos</p>}
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {specs.map(([k, v]) => v != null && v !== "" && (
          <div key={k} className="contents"><dt className="text-stone-500">{k}</dt><dd className="break-words" dir="auto">{v}</dd></div>
        ))}
        {l.mileage_km != null && <div className="contents"><dt className="text-stone-500">Kilometres</dt><dd>{l.mileage_km.toLocaleString("en-IN")}</dd></div>}
        {l.engine_cc != null && <div className="contents"><dt className="text-stone-500">Engine</dt><dd>{l.engine_cc} cc</dd></div>}
        {l.colour && <div className="contents"><dt className="text-stone-500">Colour</dt><dd>{l.colour}</dd></div>}
      </dl>
      {l.description && <p className="whitespace-pre-line rounded bg-stone-50 p-2 text-stone-700" dir="auto">{l.description}</p>}

      <div className="rounded-md bg-stone-50 p-2">
        <p className="font-semibold">Seller{l.dealers ? ` · ${l.dealers.name}` : ""}</p>
        <p dir="ltr">{l.profiles?.email ?? l.profiles?.phone ?? "unknown"}{l.profiles?.whatsapp ? ` · ${l.profiles.whatsapp}` : ""}</p>
        {s && (
          <p className="text-stone-600">
            Joined {when(s.joined)} · {history ? `other ads: ${history}` : "first ad"}
            {s.reports > 0 && <span className="font-semibold text-red-800"> · {s.reports} report{s.reports > 1 ? "s" : ""} on their ads</span>}
            {(s.banned || l.profiles?.banned) && <span className="font-semibold text-red-800"> · BANNED</span>}
          </p>
        )}
      </div>

      <form action={approveListing} className="space-y-2">
        <input type="hidden" name="returnTo" value={returnTo} />
        <input type="hidden" name="id" value={l.id} />
        <details className="rounded-md border border-stone-200 p-2">
          <summary className="cursor-pointer font-medium">Correct a detail before approving</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="space-y-0.5"><span className="text-stone-500">Variant</span><input name="variant" defaultValue={l.variant ?? ""} maxLength={60} className={input} dir="auto" /></label>
            <label className="space-y-0.5"><span className="text-stone-500">Colour</span><input name="colour" defaultValue={l.colour ?? ""} maxLength={40} className={input} dir="auto" /></label>
            <label className="space-y-0.5"><span className="text-stone-500">Kilometres</span><input name="mileage_km" defaultValue={l.mileage_km ?? ""} inputMode="numeric" pattern="\d{0,7}" className={input} dir="ltr" /></label>
            <label className="space-y-0.5"><span className="text-stone-500">Engine (cc)</span><input name="engine_cc" defaultValue={l.engine_cc ?? ""} inputMode="numeric" pattern="\d{0,5}" className={input} dir="ltr" /></label>
            <label className="col-span-2 space-y-0.5"><span className="text-stone-500">Description</span><textarea name="description" defaultValue={l.description ?? ""} rows={4} maxLength={4000} className={input} dir="auto" /></label>
          </div>
        </details>
        <button type="submit" data-approve className={btnPrimary}>Approve</button>
      </form>

      <form action={rejectListing} className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2">
        <input type="hidden" name="returnTo" value={returnTo} />
        <input type="hidden" name="id" value={l.id} />
        <select name="reason" data-reject-reason required defaultValue="" className={`${input} w-auto`} aria-label="Reason for rejecting">
          <option value="" disabled>Reject because…</option>
          {REVIEW_REASONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
        <input name="note" maxLength={300} placeholder="Note for the seller (optional)" className={`${input} min-w-0 flex-1`} dir="auto" />
        <button type="submit" className={btnDanger}>Reject</button>
      </form>
    </li>
  );
}
