import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../../dictionaries";
import { getReferenceData } from "@/lib/data";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { RentalForm } from "@/components/RentalForm";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.rentals.form.title, robots: { index: false } };
}

export default function NewRentalPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View />
    </Suspense>
  );
}

async function View() {
  const [user, locale, t, reference] = await Promise.all([getSessionUser(), getLocale(), getDictionary(), getReferenceData()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/rentals/new`} text={t.account.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const { data: partner } = await supabase.from("rental_partners").select("status").eq("user_id", user.id).maybeSingle();
  if (partner?.status !== "approved") {
    return (
      <div className="space-y-3">
        <p className="rounded-lg border border-stone-200 bg-white p-4">{t.rentals.errors.NOT_PARTNER}</p>
        <Link href={`/${locale}/account/rentals`} className="text-brand underline">{t.rentals.partner.title}</Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t.rentals.form.title}</h1>
      <RentalForm locale={locale} userId={user.id} reference={reference} t={t.rentals} />
    </div>
  );
}
