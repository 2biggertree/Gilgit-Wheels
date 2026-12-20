"use client";

import { useEffect } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { NOTIFICATIONS_EVENT } from "./NotificationsBell";

/** Opening the inbox marks everything as read (the list keeps showing what was new). */
export function MarkNotificationsRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread === 0) return;
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    void supabase.rpc("mark_notifications_read").then(() => window.dispatchEvent(new Event(NOTIFICATIONS_EVENT)));
  }, [unread]);
  return null;
}
