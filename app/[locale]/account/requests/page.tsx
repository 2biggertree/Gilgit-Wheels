import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { fill } from "@/lib/i18n";
import { formatDate, orderState } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.checks.requestsTitle, robots: { index: false } };
}

export default function RequestsPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
      <List />
    </Suspense>
  );
}

type Row = {
  id: string;
  kind: "inspection" | "paperwork";
  status: "awaiting_payment" | "paid" | "assigned" | "done" | "cancelled";
  preferred_date: string;
  partner: string | null;
  scheduled_on: string | null;
  result_text: string | null;
  result_files: string[];
  created_at: string;
  orders: { id: string; status: "awaiting_payment" | "submitted" | "confirmed" | "rejected" | "refunded"; expires_at: string } | null;
  listings: { id: string; year: number; variant: string | null; makes: { name: string } | null; models: { name: string } | null } | null;
};

const TONE: Record<string, string> = {
  awaiting_payment: "bg-amber-100 text-amber-900",
  paid: "bg-sky-100 text-sky-900",
  assigned: "bg-sky-100 text-sky-900",
  done: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-stone-200 text-stone-700",
  expired: "bg-stone-200 text-stone-700",
};

async function List() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  const c = t.checks;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/requests`} text={t.account.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const { data } = await supabase
    .from("check_requests")
    .select("id, kind, status, preferred_date, partner, scheduled_on, result_text, result_files, created_at, orders(id, status, expires_at), listings(id, year, variant, makes(name), models(name))")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as unknown as Row[];

  // Result files are private: short-lived signed links, made with the requester's own session.
  const links = new Map<string, { path: string; url: string }[]>();
  for (const r of rows) {
    if (r.status !== "done" || r.result_files.length === 0) continue;
    const { data: signed } = await supabase.storage.from("check-results").createSignedUrls(r.result_files, 3600);
    links.set(r.id, (signed ?? []).flatMap((s) => (s.signedUrl && s.path ? [{ path: s.path, url: s.signedUrl }] : [])));
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{c.requestsTitle}</h1>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">{c.requestsEmpty}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const expired = r.status === "awaiting_payment" && r.orders && orderState({ status: r.orders.status === "submitted" ? "submitted" : "awaiting_payment", expires_at: r.orders.expires_at }) === "expired";
            const state = expired ? "expired" : r.status;
            const title = r.listings ? [r.listings.makes?.name, r.listings.models?.name, r.listings.variant, r.listings.year].filter(Boolean).join(" ") : "";
            return (
              <li key={r.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{c[r.kind].name}</p>
                    {r.listings && <Link href={`/${locale}/listing/${r.listings.id}`} className="text-sm text-brand underline" dir="auto">{title}</Link>}
                    <p className="text-xs text-stone-500">{fill(c.preferredOn, { date: formatDate(r.preferred_date, locale) })}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[state]}`}>{c.status[state as keyof typeof c.status]}</span>
                </div>
                {r.status === "awaiting_payment" && !expired && r.orders && (
                  <Link href={`/${locale}/pay/${r.orders.id}`} className="inline-block rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">
                    {r.orders.status === "submitted" ? c.viewPayment : c.payNow}
                  </Link>
                )}
                {r.status === "assigned" && (
                  <p className="text-sm text-stone-700" dir="auto">
                    {[r.partner, r.scheduled_on ? formatDate(r.scheduled_on, locale) : null].filter(Boolean).join(" · ")}
                  </p>
                )}
                {r.status === "done" && (
                  <div className="space-y-2 rounded-md bg-emerald-50 p-3 text-sm">
                    <p className="font-medium">{c.result}</p>
                    <p className="whitespace-pre-line" dir="auto">{r.result_text}</p>
                    {(links.get(r.id) ?? []).length > 0 && (
                      <ul className="space-y-1">
                        {(links.get(r.id) ?? []).map((f, i) => (
                          <li key={f.path}>
                            <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-brand underline">{fill(c.file, { n: String(i + 1) })}</a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
