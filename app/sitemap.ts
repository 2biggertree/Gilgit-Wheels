import type { MetadataRoute } from "next";
import { getSitemapData } from "@/lib/data";
import { locales } from "@/lib/i18n";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site) return [];
  const { listings, dealers } = await getSitemapData();
  const entry = (path: string, lastModified?: string): MetadataRoute.Sitemap =>
    locales.map((l) => ({
      url: `${site}/${l}${path}`,
      lastModified,
      alternates: { languages: Object.fromEntries(locales.map((x) => [x, `${site}/${x}${path}`])) },
    }));
  return [
    ...entry(""),
    ...entry("/search"),
    ...entry("/terms"),
    ...entry("/privacy"),
    ...listings.flatMap((l) => entry(`/listing/${l.id}`, l.updated_at)),
    ...dealers.flatMap((d) => entry(`/dealer/${d.slug}`)),
  ];
}
