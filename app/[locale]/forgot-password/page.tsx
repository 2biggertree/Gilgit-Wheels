import type { Metadata } from "next";
import { getDictionary, getLocale } from "../dictionaries";
import { ForgotPasswordForm } from "@/components/PasswordReset";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.reset.forgotTitle, robots: { index: false } };
}

export default async function Page() {
  const locale = await getLocale();
  const t = await getDictionary();
  return (
    <div className="mx-auto max-w-sm space-y-6">
      <h1 className="text-xl font-bold">{t.reset.forgotTitle}</h1>
      <ForgotPasswordForm locale={locale} t={t.reset} />
    </div>
  );
}
