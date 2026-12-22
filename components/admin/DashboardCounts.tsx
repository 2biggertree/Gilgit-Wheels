import Link from "next/link";
import { formatRupees } from "@/lib/format";

export type Dashboard = {
  pending_ads: number;
  open_reports: number;
  submitted_payments: number | null;
  open_requests: number;
  windows: Record<"7" | "30", { new_users: number; new_ads: number; leads: number; revenue: number | null }>;
};

/** The numbers staff look at first: what is waiting (each count links to its queue), then how the site is growing. */
export function DashboardCounts({ d, locale }: { d: Dashboard; locale: string }) {
  const queues: [string, number | null, string][] = [
    ["Ads to review", d.pending_ads, ""],
    ["Open reports", d.open_reports, "/reports"],
    ["Payments to check", d.submitted_payments, "/payments"],
    ["Open requests", d.open_requests, "/requests"],
  ];
  const showMoney = d.windows["7"].revenue !== null;
  const rows: [string, (w: Dashboard["windows"]["7"]) => string][] = [
    ["New users", (w) => String(w.new_users)],
    ["New ads", (w) => String(w.new_ads)],
    ["Leads (WhatsApp and calls)", (w) => String(w.leads)],
    ...(showMoney ? ([["Revenue (confirmed)", (w) => formatRupees(w.revenue ?? 0)]] as [string, (w: Dashboard["windows"]["7"]) => string][]) : []),
  ];
  return (
    <section className="space-y-3" aria-label="Dashboard">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {queues.filter(([, n]) => n !== null).map(([label, n, path]) => (
          <li key={label}>
            <Link
              href={`/${locale}/admin${path}`}
              className={`block rounded-lg border px-3 py-2 ${n ? "border-amber-300 bg-amber-50" : "border-stone-200 bg-white"}`}
            >
              <span className="block text-2xl font-bold" dir="ltr">{n}</span>
              <span className="text-sm text-stone-600">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <table className="w-full rounded-lg border border-stone-200 bg-white text-sm">
        <thead>
          <tr className="text-start text-stone-500">
            <th className="px-3 py-2 text-start font-medium" />
            <th className="px-3 py-2 text-end font-medium">Last 7 days</th>
            <th className="px-3 py-2 text-end font-medium">Last 30 days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label} className="border-t border-stone-100">
              <td className="px-3 py-2">{label}</td>
              <td className="px-3 py-2 text-end" dir="ltr">{f(d.windows["7"])}</td>
              <td className="px-3 py-2 text-end" dir="ltr">{f(d.windows["30"])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
