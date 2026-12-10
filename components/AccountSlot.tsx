import Link from "next/link";
import { getSessionUser } from "@/lib/supabase/server";
import type { Locale } from "@/lib/i18n";
import { LogoutButton } from "./LogoutButton";

/** Header login/logout area. Reads the session, so render inside <Suspense>. */
export async function AccountSlot({
  locale,
  loginLabel,
  logoutLabel,
  myAdsLabel,
}: {
  locale: Locale;
  loginLabel: string;
  logoutLabel: string;
  myAdsLabel: string;
}) {
  const user = await getSessionUser();

  if (!user) {
    return (
      <Link href={`/${locale}/login`} className="rounded-md bg-white px-3 py-1 font-medium text-brand-dark">
        {loginLabel}
      </Link>
    );
  }

  return (
    <span className="flex items-center gap-2">
      <Link href={`/${locale}/my-ads`} className="rounded-md bg-white px-3 py-1 font-medium text-brand-dark">
        {myAdsLabel}
      </Link>
      <LogoutButton label={logoutLabel} />
    </span>
  );
}
