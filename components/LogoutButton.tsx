"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        // Loaded on click so the ~70 KB auth library is not downloaded on every page.
        const { getSupabaseBrowser } = await import("@/lib/supabase/client");
        await getSupabaseBrowser()?.auth.signOut();
        router.refresh();
        setBusy(false);
      }}
      className="rounded-md border border-white/40 px-2.5 py-1 hover:bg-white/10 disabled:opacity-60"
    >
      {label}
    </button>
  );
}
