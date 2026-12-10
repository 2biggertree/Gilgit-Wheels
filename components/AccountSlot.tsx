import Link from "next/link";
import { getSessionUser } from "@/lib/supabase/server";
import type { Locale } from "@/lib/i18n";
import { formatPkMobile } from "@/lib/phone";
import { LogoutButton } from "./LogoutButton";

/** Header login/logout area. Reads the session, so render inside <Suspense>. */
export async function AccountSlot({
  locale,
  loginLabel,
  logoutLabel,
}: {
  locale: Locale;
  loginLabel: string;
  logoutLabel: string;
}) {
  const user = await getSessionUser();

  if (!user) {
    return (
      <Link href={`/${locale}/login`} className="rounded-md bg-white px-3 py-1 font-medium text-brand-dark">
        {loginLabel}
      </Link>
    );
  }

  const phone = user.phone ? formatPkMobile(`+${user.phone.replace(/^\+/, "")}`) : null;
  return (
    <span className="flex items-center gap-2">
      {phone && <span className="ltr-nums hidden sm:inline">{phone}</span>}
      <LogoutButton label={logoutLabel} />
    </span>
  );
}
