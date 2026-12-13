import { describe, expect, it } from "vitest";
import { dealerSlug } from "./slug";

// The database only accepts this shape (dealers.slug check).
const SLUG = /^[a-z0-9-]{3,60}$/;

describe("dealerSlug", () => {
  it("turns a business name into a URL name", () => {
    expect(dealerSlug("Karakoram Motors & Sons!", "a1b2c3")).toBe("karakoram-motors-sons-a1b2c3");
  });
  it("copes with Urdu-only and very long names", () => {
    expect(dealerSlug("قراقرم موٹرز", "a1b2c3")).toBe("dealer-a1b2c3");
    expect(dealerSlug("x".repeat(200), "a1b2c3")).toMatch(SLUG);
  });
});
