"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { closeCheck } from "@/lib/actions/admin";
import { getSupabaseBrowser } from "@/lib/supabase/client";

const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";

/** Staff: write the result, attach photos or a PDF (uploaded straight to private storage), and close the request. */
export function CloseCheckForm({ id }: { id: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!text.trim()) return setError("Write the result first.");
    start(async () => {
      const paths: string[] = [];
      if (files.length > 0) {
        const supabase = getSupabaseBrowser();
        if (!supabase) return setError("Upload is not available.");
        for (const [i, f] of files.entries()) {
          const ext = (f.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
          const path = `${id}/${Date.now()}-${i}.${ext}`;
          const { error: upErr } = await supabase.storage.from("check-results").upload(path, f, { contentType: f.type });
          if (upErr) return setError(`Could not upload ${f.name}: ${upErr.message}`);
          paths.push(path);
        }
      }
      const res = await closeCheck({ id, text, files: paths });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-2" noValidate>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={4000} placeholder="Result for the buyer" className={field} dir="auto" />
      <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))} className="block w-full text-sm" />
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save result and close"}</button>
    </form>
  );
}
