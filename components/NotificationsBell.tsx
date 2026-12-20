"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export const NOTIFICATIONS_EVENT = "gw:notifications";

/** Bell with the number of unread notifications. Counted in the browser so cached pages stay cached. */
export function NotificationsBell({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let off = false;
    async function load() {
      const supabase = getSupabaseBrowser();
      if (!supabase) return;
      const { count: n } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
      if (!off) setCount(n ?? 0);
    }
    void load();
    const on = () => void load();
    window.addEventListener(NOTIFICATIONS_EVENT, on);
    return () => {
      off = true;
      window.removeEventListener(NOTIFICATIONS_EVENT, on);
    };
  }, [pathname]);

  return (
    <Link href={href} aria-label={count > 0 ? `${label} (${count})` : label} className="relative rounded-md border border-white/40 px-2.5 py-1">
      <span aria-hidden>🔔</span>
      {count > 0 && (
        <span className="absolute -end-1.5 -top-1.5 min-w-5 rounded-full bg-amber-400 px-1 text-center text-xs font-bold leading-5 text-amber-950">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
