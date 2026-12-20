import { describe, expect, it } from "vitest";
import { DEFAULT_FEE_TIERS, feeFor, parseTiers } from "./fees";

describe("feeFor", () => {
  it("charges by price band", () => {
    const f = (p: number) => feeFor(p, DEFAULT_FEE_TIERS);
    expect([f(500_000), f(999_999), f(1_000_000), f(1_999_999), f(2_000_000), f(3_999_999), f(4_000_000), f(90_000_000)])
      .toEqual([500, 500, 650, 650, 800, 800, 999, 999]);
  });
});

describe("parseTiers", () => {
  it("falls back to the default bands for a broken setting", () => {
    expect(parseTiers(null)).toEqual(DEFAULT_FEE_TIERS);
    expect(parseTiers([{ below: 5, fee: "x" }])).toEqual(DEFAULT_FEE_TIERS);
  });
  it("reads a saved list", () => {
    expect(parseTiers([{ below: 100, fee: 1 }, { fee: 2 }])).toEqual([{ below: 100, fee: 1 }, { below: null, fee: 2 }]);
  });
});
