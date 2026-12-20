import { describe, expect, it } from "vitest";
import en from "../dictionaries/en.json";
import ur from "../dictionaries/ur.json";
import { notificationHref, notificationText, type NotificationRow } from "./notifications";

const row = (type: string, data: Record<string, unknown>): NotificationRow => ({ id: "1", type, data, created_at: "2026-12-20T10:00:00Z", read_at: null });
const text = (r: NotificationRow, locale: "en" | "ur" = "en") =>
  notificationText(r, (locale === "en" ? en : ur).notifications.types, locale, { promo_top: "Top placement" }, (locale === "en" ? en : ur).notifications.kinds, (locale === "en" ? en : ur).reviewReasons);

describe("notifications", () => {
  it("words an approval and a price drop", () => {
    expect(text(row("ad_approved", { title: "Toyota Prado 2015" }))).toBe("Your ad Toyota Prado 2015 is live.");
    expect(text(row("fav_price", { title: "Honda Civic 2018", old: 7600000, new: 7000000 }))).toBe("Price dropped on Honda Civic 2018: now 70 lac (was 76 lac).");
  });
  it("names the product and ad of a payment", () => {
    expect(text(row("payment_confirmed", { ref: "GW7K2Q", product_code: "promo_top", title: "Toyota Prado 2015" })))
      .toBe("Your payment GW7K2Q for Top placement (Toyota Prado 2015) is confirmed. Thank you!");
    expect(text(row("payment_confirmed", { ref: "GW7K2Q", product_code: "promo_top" }))).toContain("for Top placement is confirmed");
  });
  it("has a sentence in both languages for every type, and ignores unknown types", () => {
    expect(Object.keys(ur.notifications.types).sort()).toEqual(Object.keys(en.notifications.types).sort());
    expect(text(row("something_new", {}))).toBe("");
    expect(text(row("ad_approved", { title: "X" }), "ur")).toContain("X");
  });
  it("gives the reason an ad was rejected", () => {
    expect(text(row("ad_rejected", { title: "Honda Civic 2018", code: "photos", note: "First photo is blurry." })))
      .toBe("Your ad Honda Civic 2018 was not approved. The photos need to be better (clear, the whole vehicle in the first one). First photo is blurry. You can fix it and send it again.");
    expect(text(row("ad_rejected", { title: "X", code: "other" }))).toContain("Your ad was not approved.");
  });
  it("tells the buyer about new ads on a saved search", () => {
    const r = row("search_alert", { name: "Prado under 80 lac", count: 3, query: "make=toyota&priceMax=80", listing_id: "abc" });
    expect(text(r)).toBe("New on your saved search Prado under 80 lac: 3.");
    expect(notificationHref(r, "en")).toBe("/en/search?make=toyota&priceMax=80");
    expect(notificationHref(row("search_alert", { name: "All", count: 1, query: "" }), "ur")).toBe("/ur/search");
  });
  it("words the inspection and paperwork-check steps", () => {
    expect(text(row("check_requested", { title: "Toyota Prado 2015", date: "2026-12-28" }))).toContain("requested an inspection of your ad Toyota Prado 2015");
    expect(text(row("check_assigned", { title: "Toyota Prado 2015", kind: "inspection", partner: "Ali Motors", date: "2026-12-28" })))
      .toBe("Your inspection for Toyota Prado 2015 is arranged: Ali Motors, 28 Dec.");
    expect(text(row("check_done", { title: "Toyota Prado 2015", kind: "paperwork" }))).toBe("The result of your paperwork check for Toyota Prado 2015 is ready. Open My requests to read it.");
    expect(notificationHref(row("check_done", {}), "en")).toBe("/en/account/requests");
    expect(notificationHref(row("check_requested", { listing_id: "abc" }), "en")).toBe("/en/listing/abc");
  });
  it("links to the right place", () => {
    expect(notificationHref(row("ad_approved", { listing_id: "abc" }), "en")).toBe("/en/listing/abc");
    expect(notificationHref(row("payment_rejected", { order_id: "o1" }), "ur")).toBe("/ur/pay/o1");
    expect(notificationHref(row("ad_expired", { listing_id: "abc" }), "en")).toBe("/en/my-ads");
    expect(notificationHref(row("promotion_ending", { listing_id: "abc" }), "en")).toBe("/en/my-ads/abc/promote");
  });
});
