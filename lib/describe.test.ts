import { describe, expect, it } from "vitest";
import { describeFilters } from "./describe";
import { parseFilters } from "./search";
import type { ReferenceData } from "./types";

const ref = {
  districts: [{ id: 1, slug: "gilgit", name_en: "Gilgit", name_ur: "گلگت" }],
  towns: [{ id: 1, district_id: 1, slug: "gilgit-city", name_en: "Gilgit City", name_ur: "گلگت شہر" }],
  makes: [{ id: 1, slug: "toyota", name: "Toyota" }],
  models: [{ id: 1, make_id: 1, slug: "prado", name: "Prado", is_ncp_common: true, kind: "car" }],
  paperwork: [{ code: "custom_paid", label_en: "Custom-paid", label_ur: "کسٹم پیڈ" }],
} as unknown as ReferenceData;
const words = { car: "Cars", bike: "Motorbikes", dealer: "Dealer", private: "Private" };

describe("describeFilters", () => {
  it("writes a search in plain words", () => {
    const f = parseFilters({ make: "toyota", model: "prado", yearMin: "2015", priceMax: "80", district: "gilgit", type: "car" });
    expect(describeFilters(f, ref, "en", words)).toEqual(["Cars", "Toyota Prado", "2015+", "≤ 80 lac", "Gilgit"]);
  });
  it("is empty when nothing is filtered, and ignores slugs it does not know", () => {
    expect(describeFilters(parseFilters({}), ref, "en", words)).toEqual([]);
    expect(describeFilters(parseFilters({ make: "nope" }), ref, "en", words)).toEqual([]);
  });
});
