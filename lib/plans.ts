import type { Locale } from "./i18n";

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
  method: string | null;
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

/** One place a buyer can send money: a wallet or a bank. `name` is what the buyer sees and what the order records. */
export type PaymentAccount = { name: string; title: string; number: string };

export const MAX_ACCOUNTS = 12;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const LEGACY_NAMES: Record<string, string> = { jazzcash: "JazzCash", easypaisa: "Easypaisa", bank: "Bank transfer" };

/** The payment_accounts setting is free-form JSON (a list; the first version was an object); read it defensively. */
export function parseAccounts(value: unknown): PaymentAccount[] {
  if (Array.isArray(value)) {
    return value
      .map((a) => {
        const v = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
        return { name: text(v.name), title: text(v.title), number: text(v.number) };
      })
      .filter((a) => a.name && a.number)
      .slice(0, MAX_ACCOUNTS);
  }
  const v = (value && typeof value === "object" ? value : {}) as Record<string, Record<string, unknown> | undefined>;
  return ["jazzcash", "easypaisa", "bank"]
    .map((k) => ({
      name: k === "bank" && text(v.bank?.bank) ? text(v.bank?.bank) : LEGACY_NAMES[k],
      title: text(v[k]?.title),
      number: text(v[k]?.number),
    }))
    .filter((a) => a.number);
}

/** Orders made before the list existed store "jazzcash", "easypaisa" or "bank". */
export const methodLabel = (method: string) => LEGACY_NAMES[method] ?? method;

export function formatDate(iso: string, locale: Locale) {
  return new Date(iso).toLocaleDateString(locale === "ur" ? "ur-PK" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}
