import type { Locale } from "@/lib/i18n";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/** Canonical address of a page plus its Urdu and English versions. `path` starts after the locale. */
export function alternates(locale: Locale, path: string) {
  return { canonical: `/${locale}${path}`, languages: { en: `/en${path}`, ur: `/ur${path}` } };
}
