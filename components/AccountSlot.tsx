import Link from "next/link";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import type { Locale } from "@/lib/i18n";
import { LogoutButton } from "./LogoutButton";
import { NotificationsBell } from "./NotificationsBell";

/** Header login/logout area. Reads the session, so render inside <Suspense>. */
export async function AccountSlot({
  locale,
  loginLabel,
  logoutLabel,
  accountLabel,
  notificationsLabel,
}: {
  locale: Locale;
  loginLabel: string;
  logoutLabel: string;
  accountLabel: string;
  notificationsLabel: string;
}) {
  const user = await getSessionUser();
  const isAdmin = user ? ((await (await createSupabaseServer())?.rpc("is_admin"))?.data ?? false) === true : false;

  if (!user) {
    return (
      <Link href={`/${locale}/login`} className="rounded-md bg-white px-3 py-1 font-medium text-brand-dark">
        {loginLabel}
      </Link>
    );
  }

  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      {isAdmin && (
        <Link href={`/${locale}/admin`} className="rounded-md border border-white/40 px-2.5 py-1">
          Admin
        </Link>
      )}
      <NotificationsBell href={`/${locale}/account/notifications`} label={notificationsLabel} />
      <Link href={`/${locale}/account`} className="rounded-md bg-white px-3 py-1 font-medium text-brand-dark">
        {accountLabel}
      </Link>
      <LogoutButton label={logoutLabel} />
    </span>
  );
}
