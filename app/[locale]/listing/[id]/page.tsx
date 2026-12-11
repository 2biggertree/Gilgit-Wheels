import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { getPublicListing } from "@/lib/data";
import { carTitle, formatKm, formatPrice, formatRupees, photoUrl } from "@/lib/format";
import { BODY_TYPES, DRIVES, FUELS, REGISTRATION_AREAS, TRANSMISSIONS, label } from "@/lib/options";
import { fill } from "@/lib/i18n";
import { telLink, whatsappLink } from "@/lib/whatsapp";
import Link from "next/link";
import { ReportForm } from "@/components/ReportForm";
import { StatusBadge } from "@/components/StatusBadge";

export async function generateMetadata({ params }: PageProps<"/[locale]/listing/[id]">): Promise<Metadata> {
  const { id } = await params;
  const [data, locale, t] = await Promise.all([getPublicListing(id), getLocale(), getDictionary()]);
  if (!data) return { title: t.errors.NOT_FOUND, robots: { index: false } };
  const l = data.listing;
  const title = `${carTitle(l)} · ${formatPrice(l.price_pkr, locale)}`;
  const place = locale === "ur" ? l.town_ur : l.town_en;
  const status = locale === "ur" ? l.paperwork_ur : l.paperwork_en;
  return {
    title,
    description: `${place} · ${status}${l.description ? ` · ${l.description.slice(0, 140)}` : ""}`,
    openGraph: { title, images: data.photos[0] ? [photoUrl(data.photos[0].path)] : [] },
  };
}

export default function ListingPage({ params }: PageProps<"/[locale]/listing/[id]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <ListingView params={params} />
    </Suspense>
  );
}

function ListingSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden>
      <div className="aspect-[4/3] rounded-lg bg-stone-200" />
      <div className="h-6 w-2/3 rounded bg-stone-200" />
      <div className="h-8 w-1/3 rounded bg-stone-200" />
    </div>
  );
}

async function ListingView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, locale, t] = await Promise.all([getPublicListing(id), getLocale(), getDictionary()]);
  if (!data) notFound();
  const { listing: l, photos } = data;
  const tl = t.listing;
  const title = carTitle(l);
  const price = formatPrice(l.price_pkr, locale);
  const sold = l.status === "sold";
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const message = fill(tl.whatsappMessage, { car: title, price, url: `${siteUrl}/${locale}/listing/${l.id}` });

  const specs: [string, React.ReactNode][] = [
    [t.post.fields.year, <span key="y" className="ltr-nums">{l.year}</span>],
    ...(l.mileage_km != null ? [[t.post.fields.mileage, <span key="m" className="ltr-nums">{formatKm(l.mileage_km)}</span>] as [string, React.ReactNode]] : []),
    ...(l.engine_cc != null ? [[t.post.fields.engine, <span key="e" className="ltr-nums">{l.engine_cc} cc</span>] as [string, React.ReactNode]] : []),
    [t.post.fields.fuel, label(FUELS, l.fuel, locale)],
    [t.post.fields.transmission, label(TRANSMISSIONS, l.transmission, locale)],
    [t.post.fields.body, label(BODY_TYPES, l.body_type, locale)],
    [t.post.fields.drive, label(DRIVES, l.drive, locale)],
    ...(l.colour ? [[t.post.fields.colour, l.colour] as [string, React.ReactNode]] : []),
    [tl.registration, label(REGISTRATION_AREAS, l.registration_area, locale)],
    ...(l.chassis_masked ? [[tl.chassis, <span key="c" className="ltr-nums font-mono">{l.chassis_masked}</span>] as [string, React.ReactNode]] : []),
  ];

  const posted = l.published_at
    ? new Intl.DateTimeFormat(locale === "ur" ? "ur-PK" : "en-PK", { dateStyle: "medium" }).format(new Date(l.published_at))
    : null;

  return (
    <article className="space-y-5 pb-20">
      {/* Gallery: native horizontal scroll-snap, no JavaScript. */}
      {photos.length > 0 && (
        <div className="-mx-4 flex snap-x snap-mandatory overflow-x-auto sm:mx-0 sm:rounded-lg" dir="ltr">
          {photos.map((p, i) => (
            <figure key={p.position} className="relative w-full shrink-0 snap-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized on upload, served from CDN */}
              <img
                src={photoUrl(p.path)}
                alt={fill(tl.photoOf, { n: String(i + 1), total: String(photos.length) })}
                width={p.width ?? undefined}
                height={p.height ?? undefined}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : "auto"}
                decoding="async"
                className="aspect-[4/3] w-full bg-stone-200 object-cover"
              />
              <figcaption className="absolute bottom-2 end-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                {i + 1}/{photos.length}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge listing={l} locale={locale} />
          {sold && <span className="rounded-full bg-stone-800 px-2 py-0.5 text-xs font-semibold text-white">{tl.sold}</span>}
        </div>
        <h1 className="text-xl font-bold" dir="auto">{title}</h1>
        <p className="text-2xl font-bold text-brand-dark">
          {price}{" "}
          <span className="text-sm font-normal text-stone-500">
            <span className="ltr-nums">({formatRupees(l.price_pkr)})</span> · {l.negotiable ? tl.negotiable : tl.fixed}
          </span>
        </p>
        <p className="text-stone-600">
          {locale === "ur" ? `${l.town_ur}، ${l.district_ur}` : `${l.town_en}, ${l.district_en}`}
          {posted && <> · {tl.posted} {posted}</>}
        </p>
      </header>

      <section className={`rounded-lg p-4 ${l.is_ncp ? "bg-amber-50 text-amber-950" : "bg-stone-100"}`}>
        <h2 className="font-semibold">{tl.driveNote}</h2>
        <p className="mt-1">{locale === "ur" ? l.drive_note_ur : l.drive_note_en}</p>
        {l.is_ncp && <p className="mt-2 text-sm">{tl.ncpWarning}</p>}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">{tl.specs}</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-stone-200 bg-white p-4 text-sm">
          {specs.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-stone-500">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {l.description && (
        <section>
          <h2 className="mb-2 font-semibold">{tl.description}</h2>
          <p className="whitespace-pre-line rounded-lg border border-stone-200 bg-white p-4" dir="auto">{l.description}</p>
        </section>
      )}

      <section className="rounded-lg border border-stone-200 bg-white p-4 text-sm">
        <h2 className="font-semibold">{tl.seller}</h2>
        {l.dealer_name ? (
          <p className="mt-1">
            {l.dealer_slug ? (
              <Link href={`/${locale}/dealer/${l.dealer_slug}`} className="font-medium text-brand underline" dir="auto">{l.dealer_name}</Link>
            ) : (
              l.dealer_name
            )}{" "}
            · {tl.dealer}
            {l.dealer_verified && <span className="ms-2 rounded bg-brand-soft px-1.5 py-0.5 text-xs font-semibold text-brand-dark">✓ {tl.verified}</span>}
          </p>
        ) : (
          <p className="mt-1">{tl.private}</p>
        )}
      </section>

      <ReportForm listingId={l.id} t={t.report} />

      {/* Contact bar: fixed to the bottom on phones. */}
      {!sold && l.contact_phone && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl gap-3">
            <a
              href={whatsappLink(l.contact_phone, message)}
              target="_blank"
              rel="noopener"
              className="flex-1 rounded-lg bg-[#25D366] px-4 py-3 text-center font-semibold text-white"
            >
              {tl.whatsapp}
            </a>
            <a href={telLink(l.contact_phone)} className="flex-1 rounded-lg bg-brand px-4 py-3 text-center font-semibold text-white">
              {tl.call}
            </a>
          </div>
        </div>
      )}
    </article>
  );
}
