import { fill, type Locale } from "./i18n";
import { formatPrice } from "./format";

export type NotificationRow = {
  id: string;
  type: string;
  data: Record<string, unknown>;
  created_at: string;
  read_at: string | null;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const date = (v: unknown, locale: Locale) =>
  typeof v === "string" ? new Date(v).toLocaleDateString(locale === "ur" ? "ur-PK" : "en-GB", { day: "numeric", month: "short" }) : "";

/** The sentence for a notification, in the reader's language. Unknown types read as nothing (they are skipped). */
export function notificationText(
  n: NotificationRow,
  templates: Record<string, string>,
  locale: Locale,
  productNames: Record<string, string>,
  kindNames: Record<string, string>,
  reasonNames: Record<string, string> = {},
): string {
  const template = templates[n.type];
  if (!template) return "";
  const d = n.data;
  const product = productNames[str(d.product_code)] ?? str(d.product_code);
  const title = str(d.title);
  return fill(template, {
    title,
    date: date(d.expires_at ?? d.ends_at ?? d.date, locale),
    details: [str(d.partner), typeof d.date === "string" ? date(d.date, locale) : ""].filter(Boolean).join(", "),
    price: typeof d.new === "number" ? formatPrice(d.new, locale) : "",
    old: typeof d.old === "number" ? formatPrice(d.old, locale) : "",
    ref: str(d.ref),
    product,
    where: title ? ` (${title})` : "",
    reason: [reasonNames[str(d.code)], str(d.note)].filter(Boolean).join(" "),
    kind: kindNames[str(d.kind)] ?? str(d.kind),
    name: str(d.name),
    count: typeof d.count === "number" ? String(d.count) : "",
  });
}

/** Where tapping a notification goes. */
export function notificationHref(n: NotificationRow, locale: Locale): string {
  const id = str(n.data.listing_id);
  const base = `/${locale}`;
  switch (n.type) {
    case "ad_approved":
    case "fav_sold":
    case "fav_price":
      return id ? `${base}/listing/${id}` : `${base}/my-ads`;
    case "ad_hidden":
    case "ad_rejected":
    case "ad_expiring":
    case "ad_expired":
      return `${base}/my-ads`;
    case "search_alert": {
      // The saved query is only ever URL parameters, so it can only lead to the search page.
      const query = str(n.data.query).replace(/^\?/, "");
      return `${base}/search${query ? `?${query}` : ""}`;
    }
    case "check_requested":
      return id ? `${base}/listing/${id}` : `${base}/my-ads`;
    case "check_assigned":
    case "check_done":
      return `${base}/account/requests`;
    case "assisted_claimed":
      return id ? `${base}/listing/${id}` : `${base}/my-ads`;
    case "instagram_posted":
      return id ? `${base}/my-ads/${id}/promote` : `${base}/my-ads`;
    case "promotion_ending":
      return id ? `${base}/my-ads/${id}/promote` : `${base}/my-ads`;
    case "rental_requested":
    case "rental_partner_approved":
    case "rental_partner_rejected":
    case "rental_approved":
    case "rental_rejected":
      return `${base}/account/rentals`;
    case "rental_confirmed":
      return n.data.role === "owner" ? `${base}/account/rentals` : `${base}/account/bookings`;
    case "rental_cancelled":
      // Told the other side: when the tourist cancelled, the owner is the one reading.
      return n.data.by === "tourist" ? `${base}/account/rentals` : `${base}/account/bookings`;
    case "rental_accepted":
    case "rental_declined":
    case "rental_expired":
      return `${base}/account/bookings`;
    case "payment_confirmed":
    case "payment_rejected":
    case "payment_refunded":
      return n.data.order_id ? `${base}/pay/${str(n.data.order_id)}` : `${base}/account/payments`;
    default:
      return `${base}/account/dealer`;
  }
}
