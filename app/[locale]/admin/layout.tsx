import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getLocale } from "../dictionaries";
import { getSessionUser } from "@/lib/supabase/server";
import { getStaffRole } from "@/lib/staff";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

// [path, label, admin only]. Moderators handle ads, reports, users and flagged chassis numbers.
const TABS = [
  ["", "Review queue", false],
  ["/ads", "All ads", false],
  ["/reports", "Reports", false],
  ["/users", "Users", false],
  ["/dealers", "Dealers", true],
  ["/payments", "Payments", true],
  ["/promotions", "Promotions", true],
  ["/settings", "Settings", true],
  ["/requests", "Requests", false],
  ["/rentals", "Rentals", false],
  ["/assisted", "Assisted listing", false],
  ["/chassis", "Flagged chassis", false],
  ["/log", "Log", true],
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
  const role = await getStaffRole();
  if (!role) notFound();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{role === "admin" ? "Admin" : "Moderation"}</h1>
      <nav className="-mx-1 flex flex-wrap gap-1 text-sm" aria-label="Admin sections">
        {TABS.filter(([, , adminOnly]) => role === "admin" || !adminOnly).map(([path, label]) => (
          <Link key={path} href={`/${locale}/admin${path}`} className="rounded-md border border-stone-300 bg-white px-3 py-1.5 font-medium">
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
