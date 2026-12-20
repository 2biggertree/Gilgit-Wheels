import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const TABS = [
  ["", "Review queue"],
  ["/ads", "All ads"],
  ["/reports", "Reports"],
  ["/users", "Users"],
  ["/dealers", "Dealers"],
  ["/payments", "Payments"],
  ["/promotions", "Promotions"],
  ["/settings", "Settings"],
  ["/chassis", "Flagged chassis"],
  ["/log", "Log"],
] as const;

export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" aria-hidden />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  // Not signed in: go to login and come back here afterwards.
  if (!(await getSessionUser())) redirect(`/${locale}/login?next=/${locale}/admin`);
  const supabase = await createSupabaseServer();
  const { data } = (await supabase?.rpc("is_admin")) ?? { data: false };
  if (data !== true) notFound();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Admin</h1>
      <nav className="-mx-1 flex flex-wrap gap-1 text-sm" aria-label="Admin sections">
        {TABS.map(([path, label]) => (
          <Link key={path} href={`/${locale}/admin${path}`} className="rounded-md border border-stone-300 bg-white px-3 py-1.5 font-medium">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
