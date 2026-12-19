import { describe, expect, it } from "vitest";
import { orderState, parseAccounts } from "./plans";

const now = new Date("2026-12-20T12:00:00Z");

describe("orderState", () => {
  it("shows unpaid and rejected orders as expired after their deadline", () => {
    expect(orderState({ status: "awaiting_payment", expires_at: "2026-12-20T11:00:00Z" }, now)).toBe("expired");
    expect(orderState({ status: "rejected", expires_at: "2026-12-20T11:00:00Z" }, now)).toBe("expired");
    expect(orderState({ status: "awaiting_payment", expires_at: "2026-12-20T13:00:00Z" }, now)).toBe("awaiting_payment");
  });
  it("never expires an order that was paid or decided", () => {
    for (const status of ["submitted", "confirmed", "refunded"] as const) {
      expect(orderState({ status, expires_at: "2020-01-01T00:00:00Z" }, now)).toBe(status);
    }
  });
});

describe("parseAccounts", () => {
  it("copes with missing or wrong-typed settings", () => {
    expect(parseAccounts(null).jazzcash).toEqual({ title: "", number: "" });
    expect(parseAccounts({ bank: { bank: "HBL", number: 5 } }).bank).toEqual({ bank: "HBL", title: "", number: "" });
  });
});
