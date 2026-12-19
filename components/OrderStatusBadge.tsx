import type { OrderState } from "@/lib/plans";

const TONE: Record<OrderState, string> = {
  awaiting_payment: "bg-amber-100 text-amber-900",
  submitted: "bg-sky-100 text-sky-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-900",
  refunded: "bg-stone-200 text-stone-800",
  expired: "bg-stone-200 text-stone-500",
};

export function OrderStatusBadge({ state, label }: { state: OrderState; label: string }) {
  return <span className={`inline-block shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[state]}`}>{label}</span>;
}
