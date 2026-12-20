import type { Locale } from "./i18n";

export const PAYMENT_METHODS = ["jazzcash", "easypaisa", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type OrderStatus = "awaiting_payment" | "submitted" | "confirmed" | "rejected" | "refunded";
/** What the buyer sees: an unpaid or rejected order past its deadline reads as expired. */
export type OrderState = OrderStatus | "expired";

export type Product = {
  code: string;
  kind: "plan" | "promotion" | "service";
  name_en: string;
  name_ur: string;
  price_pkr: number;
  duration_days: number;
  listing_limit: number | null;
};

export type Order = {
  id: string;
  ref_code: string;
  product_code: string;
  amount_pkr: number;
  status: OrderStatus;
  method: PaymentMethod | null;
  txn_id: string | null;
  listing_id?: string | null;
  proof_path: string | null;
  note: string | null;
  expires_at: string;
  created_at: string;
  submitted_at: string | null;
};

export const productName = (p: Pick<Product, "name_en" | "name_ur">, locale: Locale) =>
  locale === "ur" ? p.name_ur : p.name_en;

export function orderState(o: Pick<Order, "status" | "expires_at">, now = new Date()): OrderState {
  const open = o.status === "awaiting_payment" || o.status === "rejected";
  return open && new Date(o.expires_at) <= now ? "expired" : o.status;
}

export type PaymentAccounts = {
  jazzcash: { title: string; number: string };
  easypaisa: { title: string; number: string };
  bank: { bank: string; title: string; number: string };
};

const text = (v: unknown) => (typeof v === "string" ? v : "");

/** The payment_accounts setting is free-form JSON; read it defensively. */
export function parseAccounts(value: unknown): PaymentAccounts {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, Record<string, unknown> | undefined>;
  return {
    jazzcash: { title: text(v.jazzcash?.title), number: text(v.jazzcash?.number) },
    easypaisa: { title: text(v.easypaisa?.title), number: text(v.easypaisa?.number) },
    bank: { bank: text(v.bank?.bank), title: text(v.bank?.title), number: text(v.bank?.number) },
  };
}

export function formatDate(iso: string, locale: Locale) {
  return new Date(iso).toLocaleDateString(locale === "ur" ? "ur-PK" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}
