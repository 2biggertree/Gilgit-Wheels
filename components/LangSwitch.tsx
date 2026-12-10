"use client";

import { usePathname } from "next/navigation";
import { withLocale, type Locale } from "@/lib/i18n";

/**
 * Switches between Urdu and English on the same page, keeping any filters in
 * the query string. A plain link, so it works before JavaScript loads; the
 * proxy saves the choice in a cookie.
 */
export function LangSwitch({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname();
  const other: Locale = locale === "en" ? "ur" : "en";
  const href = withLocale(pathname, other);

  return (
    <a
      href={href}
      lang={other}
      hrefLang={other}
      onClick={(e) => {
        e.preventDefault();
        // Full navigation: <html lang/dir> lives in the root layout.
        window.location.assign(href + window.location.search);
      }}
      className="rounded-md border border-white/40 px-2.5 py-1 hover:bg-white/10"
    >
      {label}
    </a>
  );
}
