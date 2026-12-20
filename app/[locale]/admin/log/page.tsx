import { createSupabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/staff";

export default async function LogPage() {
  await requireAdmin();
  const supabase = await createSupabaseServer();
  const { data } = await supabase!
    .from("admin_log")
    .select("id, action, target_type, target_id, payload, at, profiles(email)")
    .order("at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as { id: number; action: string; target_type: string; target_id: string; payload: unknown; at: string; profiles: { email: string | null } | null }[];
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Admin log (latest 100)</h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <p>
              <span className="font-semibold">{r.action}</span> · {r.target_type}{" "}
              <span className="font-mono text-xs text-stone-500">{r.target_id.slice(0, 8)}</span>
            </p>
            <p className="text-xs text-stone-500">
              {r.profiles?.email ?? "system"} · {new Date(r.at).toLocaleString("en-PK")}
              {r.payload ? ` · ${JSON.stringify(r.payload).slice(0, 120)}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
