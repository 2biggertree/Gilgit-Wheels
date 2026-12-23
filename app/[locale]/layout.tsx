import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Link from "next/link";
import "../globals.css";
import { getDictionary, getLocale } from "./dictionaries";
import { dirOf, locales } from "@/lib/i18n";
import { LangSwitch } from "@/components/LangSwitch";
import { AccountSlot } from "@/components/AccountSlot";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { FavouritesProvider } from "@/components/FavouritesProvider";

export async function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return {
    title: { default: t.meta.title, template: `%s · ${t.brand}` },
    description: t.meta.description,
    applicationName: t.brand,
    ...(process.env.NEXT_PUBLIC_SITE_URL ? { metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL) } : {}),
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: t.brand, statusBarStyle: "default" },
    alternates: { languages: { en: "/en", ur: "/ur" } },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f766e",
};

export default async function RootLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await getLocale();
  const t = await getDictionary();

  return (
    <html lang={locale} dir={dirOf(locale)} className="h-full">
      <body className="min-h-full flex flex-col bg-stone-50 text-stone-900 antialiased">
        <FavouritesProvider locale={locale} labels={{ save: t.saved.save, saved: t.saved.saved }}>
        <header className="sticky top-0 z-10 bg-brand text-white shadow-sm">
          {/* Phones: brand, language and account on top, Search and Post an ad on a second row. */}
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2 px-4 py-3 text-sm">
            <Link href={`/${locale}`} className="me-auto whitespace-nowrap text-lg font-bold tracking-tight">
              {t.brand}
            </Link>
            <nav className="order-last grid w-full grid-cols-2 gap-2 text-center sm:order-none sm:flex sm:w-auto">
              <Link href={`/${locale}/search`} className="whitespace-nowrap rounded-md border border-white/40 px-2.5 py-1.5 sm:py-1">
                {t.nav.search}
              </Link>
              <Link href={`/${locale}/post`} className="whitespace-nowrap rounded-md bg-amber-400 px-3 py-1.5 font-semibold text-stone-900 sm:py-1">
                {t.nav.postAd}
              </Link>
            </nav>
            {/* Pathname is request data on dynamic routes; fallback links to the other language's home. */}
            <Suspense
              fallback={
                <a href={`/${locale === "en" ? "ur" : "en"}`} className="whitespace-nowrap rounded-md border border-white/40 px-2.5 py-1">
                  {t.nav.language}
                </a>
              }
            >
              <LangSwitch locale={locale} label={t.nav.language} />
            </Suspense>
            <Suspense fallback={<span className="inline-block w-16" />}>
              <AccountSlot
                locale={locale}
                loginLabel={t.nav.login}
                logoutLabel={t.nav.logout}
                accountLabel={t.account.title}
                notificationsLabel={t.notifications.title}
              />
            </Suspense>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>

        <footer className="border-t border-stone-200 py-6 text-center text-sm text-stone-500">
          <p>{t.brand}: {t.footer.tagline}</p>
          <p className="mt-1 space-x-3 rtl:space-x-reverse">
            <Link href={`/${locale}/rentals`} className="underline">{t.footer.rentals}</Link>
            <Link href={`/${locale}/dealers`} className="underline">{t.footer.dealers}</Link>
            <Link href={`/${locale}/price-guide`} className="underline">{t.footer.priceGuide}</Link>
            <Link href={`/${locale}/terms`} className="underline">{t.footer.terms}</Link>
            <Link href={`/${locale}/privacy`} className="underline">{t.footer.privacy}</Link>
          </p>
        </footer>
        </FavouritesProvider>
        <ServiceWorkerRegister />
        {process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN && (
          // Privacy-friendly analytics (Plausible): no cookies. Only loads when a domain is configured.
          <script defer data-domain={process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN} src="https://plausible.io/js/script.js" />
        )}
      </body>
    </html>
  );
}
