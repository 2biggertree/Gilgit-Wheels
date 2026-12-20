import type { Metadata } from "next";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { ClaimButton } from "@/components/ClaimButton";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.claim.title, robots: { index: false, follow: false } };
}

export default function ClaimPage({ params }: PageProps<"/[locale]/claim/[token]">) {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
      <View params={params} />
    </Suspense>
  );
}

async function View({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, user, locale, t] = await Promise.all([params, getSessionUser(), getLocale(), getDictionary()]);
  const c = t.claim;
  if (!/^[0-9a-f]{64}$/.test(token)) return <p className="rounded-lg bg-stone-100 px-4 py-6 text-center">{c.invalid}</p>;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/claim/${token}`} text={c.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const { data } = await supabase.rpc("ad_claim_info", { p_token: token });
  const info = (data as { listing_id: string; title: string }[] | null)?.[0];
  if (!info) return <p className="rounded-lg bg-stone-100 px-4 py-6 text-center">{c.invalid}</p>;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-bold">{c.title}</h1>
      <p className="text-lg font-semibold" dir="auto">{info.title}</p>
      <p className="text-stone-600">{c.body}</p>
      <ClaimButton token={token} locale={locale} t={c} />
    </div>
  );
}
