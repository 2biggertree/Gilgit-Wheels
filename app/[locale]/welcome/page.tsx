import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { getReferenceData } from "@/lib/data";
import { formatPkMobile } from "@/lib/phone";
import { LoginPrompt } from "@/components/LoginPrompt";
import { SellerChoice } from "@/components/SellerChoice";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.welcome.title, robots: { index: false } };
}

/** Shown once after sign-up (and from the account page): private seller or dealer? */
export default function WelcomePage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <Choose />
    </Suspense>
  );
}

async function Choose() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/welcome`} text={t.account.loginFirst} button={t.nav.login} />;

  const [supabase, reference] = await Promise.all([createSupabaseServer(), getReferenceData()]);
  const [{ data: profile }, { data: dealer }] = await Promise.all([
    supabase!.from("profiles").select("whatsapp, town_id").eq("id", user.id).maybeSingle(),
    supabase!.from("dealers").select("id").eq("owner_id", user.id).maybeSingle(),
  ]);
  if (dealer) redirect(`/${locale}/account`);

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-bold">{t.welcome.title}</h1>
      <SellerChoice
        locale={locale}
        t={t.welcome}
        districts={reference.districts}
        towns={reference.towns}
        initialWhatsapp={profile?.whatsapp ? formatPkMobile(profile.whatsapp) : ""}
        initialTownId={profile?.town_id ?? undefined}
      />
    </div>
  );
}
