import { describe, expect, it } from "vitest";
import { normalizePkMobile, formatPkMobile } from "./phone";
import { formatPrice, formatRange, formatRupees, lacToPkr } from "./format";
import { withLocale, fill } from "./i18n";
import { listingFields, newListing, toErrorCode } from "./validation";
import { whatsappLink } from "./whatsapp";

describe("phone", () => {
  it.each([
    ["03001234567", "+923001234567"],
    ["0300 1234567", "+923001234567"],
    ["3001234567", "+923001234567"],
    ["923001234567", "+923001234567"],
    ["+92 300 1234567", "+923001234567"],
    ["0092-300-1234567", "+923001234567"],
  ])("normalises %s", (input, out) => expect(normalizePkMobile(input)).toBe(out));

  it.each(["0511234567", "0300123456", "030012345678", "", "abc"])("rejects %s", (input) =>
    expect(normalizePkMobile(input)).toBeNull(),
  );

  it("formats for display", () => expect(formatPkMobile("+923001234567")).toBe("0300 1234567"));
});

describe("price", () => {
  it("lac and crore", () => {
    expect(formatPrice(7_600_000, "en")).toBe("76 lac");
    expect(formatPrice(13_000_000, "en")).toBe("1.3 crore");
    expect(formatPrice(2_550_000, "en")).toBe("25.5 lac");
    expect(formatPrice(13_000_000, "ur")).toBe("1.3 کروڑ");
    expect(formatPrice(50_000, "en")).toBe("Rs 50,000");
  });
  it("rupees in Pakistani grouping", () => expect(formatRupees(7_600_000)).toBe("Rs 76,00,000"));
  it("lac input to PKR", () => {
    expect(lacToPkr(76)).toBe(7_600_000);
    expect(lacToPkr(12.35)).toBe(1_235_000);
  });
});

describe("i18n helpers", () => {
  it("swaps locale prefix", () => {
    expect(withLocale("/en/listing/abc", "ur")).toBe("/ur/listing/abc");
    expect(withLocale("/en", "ur")).toBe("/ur");
    expect(withLocale("/", "ur")).toBe("/ur/");
  });
  it("fills placeholders", () => expect(fill("Step {n} of {total}", { n: "1", total: "5" })).toBe("Step 1 of 5"));
});

const validFields = {
  make_id: 1, model_id: 2, variant: "TX", year: 2015, mileage_km: 120000, engine_cc: 3000,
  fuel: "diesel", transmission: "automatic", body_type: "suv", drive: "4wd", colour: null,
  price_pkr: 7_600_000, negotiable: true, town_id: 1, paperwork_status: "ncp_gb_temp",
  registration_area: "gb", chassis_no: null, description: "",
};

describe("listing validation", () => {
  it("accepts a complete ad and blanks optional text", () => {
    const r = listingFields.safeParse(validFields);
    expect(r.success).toBe(true);
    expect(r.data?.description).toBeNull();
  });

  it.each(["paperwork_status", "town_id", "price_pkr"])("rejects missing %s (acceptance criterion)", (key) => {
    expect(listingFields.safeParse({ ...validFields, [key]: "" }).success).toBe(false);
  });

  it("rejects unknown enum values", () => {
    expect(listingFields.safeParse({ ...validFields, fuel: "kerosene" }).success).toBe(false);
  });

  it("parses a database row (extra columns stripped)", () => {
    const row = { ...validFields, id: "x", status: "live", tsv: "...", created_at: "2026-12-10" };
    const r = listingFields.safeParse(row);
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("status");
  });

  it("new listing needs three photos, a chassis number, WhatsApp and a uuid", () => {
    const id = "6f1c2b0e-8a4d-4c1e-9b7a-2d3e4f5a6b7c";
    const photos = [0, 1, 2].map((position) => ({ position, path: `u/l/${position}.webp`, thumb_path: `u/l/${position}_t.webp`, width: 1280, height: 960 }));
    const ad = { ...validFields, chassis_no: "ABC-123", id, whatsapp: "03001234567", photos };
    expect(newListing.safeParse(ad).success).toBe(true);
    expect(newListing.safeParse({ ...ad, photos: photos.slice(0, 2) }).success).toBe(false);
    expect(newListing.safeParse({ ...ad, chassis_no: null }).success).toBe(false);
    expect(newListing.safeParse({ ...ad, chassis_no: " - " }).success).toBe(false);
    expect(newListing.safeParse({ ...ad, id: "nope" }).success).toBe(false);
    expect(newListing.safeParse({ ...ad, whatsapp: undefined }).success).toBe(false);
  });
});

describe("error codes", () => {
  it("maps trigger errors", () => {
    expect(toErrorCode({ message: "PAPERWORK_TOWN_NOT_ALLOWED" })).toBe("PAPERWORK_TOWN_NOT_ALLOWED");
    expect(toErrorCode({ message: "CHASSIS_DUPLICATE" })).toBe("CHASSIS_DUPLICATE");
    expect(toErrorCode({ message: "WHATSAPP_REQUIRED" })).toBe("WHATSAPP_REQUIRED");
    expect(toErrorCode({ code: "23505", message: 'duplicate key "listings_active_chassis_uniq"' })).toBe("CHASSIS_DUPLICATE");
    expect(toErrorCode({ code: "42501", message: "new row violates row-level security" })).toBe("BANNED");
    expect(toErrorCode({ message: "boom" })).toBe("GENERIC");
  });
});

describe("whatsapp", () => {
  it("builds a wa.me link with an encoded message", () => {
    expect(whatsappLink("+923001234567", "Prado 2015 – 76 lac?")).toBe(
      "https://wa.me/923001234567?text=Prado%202015%20%E2%80%93%2076%20lac%3F",
    );
  });
});

describe("formatRange", () => {
  it("writes a lac range and names both ends across crore", () => {
    expect(formatRange(7_000_000, 8_000_000, "en")).toBe("70–80 lac");
    expect(formatRange(6_500_000, 8_250_000, "en")).toBe("65–82.5 lac");
    expect(formatRange(9_000_000, 12_000_000, "en")).toBe("90 lac – 1.2 crore");
    expect(formatRange(7_000_000, 8_000_000, "ur")).toBe("70–80 لاکھ");
  });
});
