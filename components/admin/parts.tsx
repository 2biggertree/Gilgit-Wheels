import Link from "next/link";
import { formatPrice, photoUrl } from "@/lib/format";
import type { Locale } from "@/lib/i18n";
import type { ListingStatus } from "@/lib/types";

export const TONE: Record<ListingStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  live: "bg-emerald-100 text-emerald-900",
  hidden: "bg-red-100 text-red-900",
  sold: "bg-stone-200 text-stone-800",
  expired: "bg-stone-200 text-stone-600",
  rejected: "bg-red-100 text-red-900",
  deleted: "bg-stone-200 text-stone-500",
};

export type AdminListing = {
  id: string;
  status: ListingStatus;
  fee_status: "unpaid" | "paid" | "exempt";
  posted_by: string | null;
  year: number;
  variant: string | null;
  price_pkr: number;
  description: string | null;
  chassis_no: string | null;
  paperwork_status: string;
  created_at: string;
  makes: { name: string } | null;
  models: { name: string } | null;
  towns: { name_en: string } | null;
  profiles: { email: string | null; whatsapp: string | null; phone: string | null; banned: boolean } | null;
  listing_photos: { thumb_path: string; position: number }[];
};

export const LISTING_SELECT =
  "id, status, fee_status, posted_by, year, variant, price_pkr, description, chassis_no, paperwork_status, created_at, " +
  "makes(name), models(name), towns(name_en), profiles!listings_owner_id_fkey(email, whatsapp, phone, banned), listing_photos(thumb_path, position)";

export const btn = "rounded-md px-3 py-1.5 text-sm font-semibold disabled:opacity-60";
export const btnPrimary = `${btn} bg-brand text-white hover:bg-brand-dark`;
export const btnDanger = `${btn} bg-red-600 text-white hover:bg-red-700`;
export const btnPlain = `${btn} border border-stone-300 bg-white hover:bg-stone-50`;

/** A button that posts to a server action with hidden fields. */
export function ActionButton({
  action,
  fields,
  returnTo,
  className = btnPlain,
  children,
}: {
  action: (form: FormData) => Promise<void>;
  fields: Record<string, string>;
  returnTo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="returnTo" value={returnTo} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" className={className}>{children}</button>
    </form>
  );
}

export function ErrorNote({ error }: { error?: string }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
}

/** One ad with its seller details; the actions slot holds the buttons. */
export function AdminListingRow({
  l,
  locale,
  children,
}: {
  l: AdminListing;
  locale: Locale;
  children?: React.ReactNode;
}) {
  const cover = [...l.listing_photos].sort((a, b) => a.position - b.position)[0];
  const title = [l.makes?.name, l.models?.name, l.variant, l.year].filter(Boolean).join(" ");
  return (
    <li className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
      <div className="flex gap-3">
        <div className="w-24 shrink-0 self-start overflow-hidden rounded bg-stone-100">
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl(cover.thumb_path)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-0.5 text-sm">
          <p className="truncate font-semibold" dir="auto">
            <Link href={`/${locale}/listing/${l.id}`} className="underline" target="_blank">{title}</Link>
          </p>
          <p>
            {formatPrice(l.price_pkr, locale)} · {l.towns?.name_en} · {l.paperwork_status}
          </p>
          <p className="text-stone-500">
            {l.profiles?.email ?? l.profiles?.phone ?? "unknown seller"}
            {l.profiles?.whatsapp ? ` · ${l.profiles.whatsapp}` : ""}
            {l.profiles?.banned ? " · BANNED" : ""}
          </p>
          {l.chassis_no && <p className="font-mono text-xs text-stone-500">{l.chassis_no}</p>}
          {l.posted_by && <p className="text-xs font-medium text-amber-800">Posted by staff for the seller</p>}
          <p className="text-xs text-stone-400">{new Date(l.created_at).toLocaleString("en-PK")}</p>
        </div>
        <span className={`h-fit rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[l.status]}`}>{l.status}{l.status === "pending" && l.fee_status === "unpaid" ? " · fee unpaid" : ""}</span>
      </div>
      {l.description && <p className="whitespace-pre-line text-sm text-stone-700" dir="auto">{l.description}</p>}
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </li>
  );
}
