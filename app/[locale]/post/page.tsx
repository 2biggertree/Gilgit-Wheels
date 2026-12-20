import type { Metadata } from "next";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { formatPkMobile } from "@/lib/phone";
import { getReferenceData } from "@/lib/data";
import { parseTiers } from "@/lib/fees";
import { PostWizard } from "@/components/PostWizard";
import { LoginPrompt } from "@/components/LoginPrompt";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.post.title, robots: { index: false } };
}

export default async function PostPage() {
  const t = await getDictionary();
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">{t.post.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
        <PostGate />
      </Suspense>
    </div>
  );
}

async function PostGate() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/post`} text={t.post.loginFirst} button={t.nav.login} />;
  const [reference, supabase] = await Promise.all([getReferenceData(), createSupabaseServer()]);
  const [{ data: profile }, { data: waived }, { data: tierSetting }] = await Promise.all([
    supabase!.from("profiles").select("whatsapp, town_id").eq("id", user.id).maybeSingle(),
    supabase!.rpc("ad_fee_waived", { p_owner: user.id }),
    supabase!.from("settings").select("value").eq("key", "ad_fee_tiers").maybeSingle(),
  ]);
  const initialWhatsapp = profile?.whatsapp ? formatPkMobile(profile.whatsapp) : "";
  return (
    <PostWizard
      locale={locale}
      userId={user.id}
      initialWhatsapp={initialWhatsapp}
      initialTownId={profile?.town_id ?? undefined}
      reference={reference}
      feeTiers={waived === true ? null : parseTiers(tierSetting?.value)}
      t={t.post}
      errorsT={t.errors}
    />
  );
}
