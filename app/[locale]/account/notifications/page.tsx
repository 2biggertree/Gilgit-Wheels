import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { MarkNotificationsRead } from "@/components/MarkNotificationsRead";
import { notificationHref, notificationText, type NotificationRow } from "@/lib/notifications";
import { formatDate, productName, type Product } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.notifications.title, robots: { index: false } };
}

export default async function NotificationsPage() {
  const t = await getDictionary();
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-bold">{t.notifications.title}</h1>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
        <Inbox />
      </Suspense>
    </div>
  );
}

async function Inbox() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/notifications`} text={t.account.loginFirst} button={t.nav.login} />;

  const supabase = (await createSupabaseServer())!;
  const [{ data }, { data: products }] = await Promise.all([
    supabase.from("notifications").select("id, type, data, created_at, read_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("products").select("code, name_en, name_ur"),
  ]);
  const productNames = Object.fromEntries(((products ?? []) as Product[]).map((p) => [p.code, productName(p, locale)]));
  const n = t.notifications;
  const items = ((data ?? []) as NotificationRow[])
    .map((row) => ({ row, text: notificationText(row, n.types, locale, productNames, n.kinds, t.reviewReasons) }))
    .filter((i) => i.text);
  const unread = items.filter((i) => !i.row.read_at).length;

  if (items.length === 0) return <p className="rounded-lg border border-stone-200 bg-white p-5 text-stone-600">{n.empty}</p>;

  return (
    <>
      <MarkNotificationsRead unread={unread} />
      <ul className="space-y-2">
        {items.map(({ row, text }) => (
          <li key={row.id}>
            <Link
              href={notificationHref(row, locale)}
              className={`block rounded-lg border p-3 ${row.read_at ? "border-stone-200 bg-white" : "border-brand/40 bg-brand-soft"}`}
            >
              <p dir="auto" className={row.read_at ? "" : "font-medium"}>{text}</p>
              <p className="mt-1 text-xs text-stone-500">{formatDate(row.created_at, locale)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
