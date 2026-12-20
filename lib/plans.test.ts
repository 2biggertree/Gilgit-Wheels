import { describe, expect, it } from "vitest";
import { methodLabel, orderState, parseAccounts } from "./plans";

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
    expect(parseAccounts(null)).toEqual([]);
    expect(parseAccounts([{ name: "HBL", number: 5 }, { name: "NayaPay", title: "A", number: "0311" }])).toEqual([
      { name: "NayaPay", title: "A", number: "0311" },
    ]);
  });
  it("reads the first, object-shaped version", () => {
    expect(parseAccounts({ jazzcash: { title: "", number: "" }, bank: { bank: "HBL", title: "A", number: "123" } })).toEqual([
      { name: "HBL", title: "A", number: "123" },
    ]);
  });
  it("labels old orders", () => {
    expect(methodLabel("easypaisa")).toBe("Easypaisa");
    expect(methodLabel("NayaPay")).toBe("NayaPay");
  });
});
