import { getLocale } from "../../dictionaries";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setBanned } from "@/lib/actions/admin";
import { ActionButton, ErrorNote, btnDanger, btnPlain } from "@/components/admin/parts";

type User = { id: string; full_name: string | null; towns: { name_en: string } | null; email: string | null; phone: string | null; whatsapp: string | null; role: string; banned: boolean; created_at: string };

export default async function UsersPage({ searchParams }: PageProps<"/[locale]/admin/users">) {
  const [sp, locale, supabase] = await Promise.all([searchParams, getLocale(), createSupabaseServer()]);
  const { data } = await supabase!
    .from("profiles")
    .select("id, full_name, towns(name_en), email, phone, whatsapp, role, banned, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as User[];
  const returnTo = `/${locale}/admin/users`;

  return (
    <section className="space-y-3">
      <ErrorNote error={typeof sp.error === "string" ? sp.error : undefined} />
      <h2 className="font-semibold">Users ({rows.length})</h2>
      <ul className="space-y-2">
        {rows.map((u) => (
          <li key={u.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
            <div className="min-w-0">
              {u.full_name && (
                <p className="truncate font-semibold" dir="auto">
                  {u.full_name}
                  {u.towns && <span className="font-normal text-stone-500"> · {u.towns.name_en}</span>}
                </p>
              )}
              <p className="truncate font-medium" dir="ltr">{u.email ?? u.phone ?? u.id}</p>
              <p className="text-xs text-stone-500">
                {u.role}{u.banned ? " · BANNED" : ""}{u.whatsapp ? ` · ${u.whatsapp}` : ""} · {new Date(u.created_at).toLocaleDateString("en-PK")}
              </p>
            </div>
            {u.role !== "admin" && (
              <ActionButton action={setBanned} fields={{ id: u.id, banned: String(!u.banned) }} returnTo={returnTo} className={u.banned ? btnPlain : btnDanger}>
                {u.banned ? "Unban" : "Ban"}
              </ActionButton>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
