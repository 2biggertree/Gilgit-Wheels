import type { Metadata } from "next";
import { getDictionary, getLocale } from "../dictionaries";
import { LoginForm } from "@/components/LoginForm";
import { supabaseEnv } from "@/lib/supabase/env";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.login.title, robots: { index: false } };
}

export default async function LoginPage() {
  const locale = await getLocale();
  const t = await getDictionary();

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <h1 className="text-xl font-bold">{t.login.title}</h1>
      <LoginForm locale={locale} t={t.login} configured={supabaseEnv() !== null} />
    </div>
  );
}
