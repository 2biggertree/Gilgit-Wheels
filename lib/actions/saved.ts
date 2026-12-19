"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { filtersToQuery, parseFilters } from "@/lib/search";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";

export type SaveSearchResult = { ok: true } | { ok: false; code: "NOT_SIGNED_IN" | "INVALID" | "SEARCH_LIMIT" | "GENERIC" };

const input = z.object({ name: z.string().trim().min(1).max(60), query: z.string().max(500) });

/** Save the filters of the search page under a name. The query is re-read and re-written so only valid filters are stored. */
export async function saveSearch(data: z.input<typeof input>): Promise<SaveSearchResult> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "NOT_SIGNED_IN" };
  const parsed = input.safeParse(data);
  if (!parsed.success) return { ok: false, code: "INVALID" };
  const filters = parseFilters(Object.fromEntries(new URLSearchParams(parsed.data.query)));
  const query = filtersToQuery(filters, { page: 1 }).replace(/^\?/, "");
  const { error } = await supabase.from("saved_searches").insert({ name: parsed.data.name, query });
  if (!error) return { ok: true };
  return { ok: false, code: error.message.includes("SEARCH_LIMIT") ? "SEARCH_LIMIT" : "GENERIC" };
}

const locale = z.enum(["en", "ur"]);
const uuid = z.string().uuid();

/** "View results": marks everything up to now as seen, then opens the search. */
export async function openSearch(form: FormData) {
  const l = locale.safeParse(form.get("locale"));
  const id = uuid.safeParse(form.get("id"));
  if (!l.success || !id.success) redirect("/");
  const supabase = await createSupabaseServer();
  const { data } = await supabase!
    .from("saved_searches")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", id.data)
    .select("query")
    .maybeSingle();
  redirect(`/${l.data}/search${data?.query ? `?${data.query}` : ""}`);
}

export async function deleteSearch(form: FormData) {
  const l = locale.safeParse(form.get("locale"));
  const id = uuid.safeParse(form.get("id"));
  if (!l.success || !id.success) redirect("/");
  const supabase = await createSupabaseServer();
  await supabase!.from("saved_searches").delete().eq("id", id.data);
  redirect(`/${l.data}/account/searches`);
}
