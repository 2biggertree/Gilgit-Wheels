import { describe, expect, it } from "vitest";
import { activeFilterCount, filtersToQuery, ncpBlocked, parseFilters, safeTerm } from "./search";

describe("parseFilters", () => {
  it("returns defaults for an empty query", () => {
    const f = parseFilters({});
    expect(f.sort).toBe("newest");
    expect(f.page).toBe(1);
    expect(activeFilterCount(f)).toBe(0);
  });

  it("reads valid values", () => {
    const f = parseFilters({ q: " prado ", make: "toyota", yearMin: "2010", priceMax: "80", fuel: "diesel", sort: "price_asc", page: "3" });
    expect(f).toMatchObject({ q: "prado", make: "toyota", yearMin: 2010, priceMax: 80, fuel: "diesel", sort: "price_asc", page: 3 });
    expect(activeFilterCount(f)).toBe(5);
  });

  it("drops invalid values instead of failing", () => {
    const f = parseFilters({ make: "To yota!", yearMin: "abc", fuel: "water", sort: "random", page: "-4", body: "suv" });
    expect(f.make).toBeUndefined();
    expect(f.yearMin).toBeUndefined();
    expect(f.fuel).toBeUndefined();
    expect(f.sort).toBe("newest");
    expect(f.page).toBe(1);
    expect(f.body).toBe("suv");
  });

  it("swaps reversed ranges and takes the first of repeated params", () => {
    const f = parseFilters({ yearMin: "2020", yearMax: "2010", priceMin: ["50", "10"], priceMax: "20" });
    expect(f.yearMin).toBe(2010);
    expect(f.yearMax).toBe(2020);
    expect(f.priceMin).toBe(20);
    expect(f.priceMax).toBe(50);
  });
});

describe("filtersToQuery", () => {
  it("round-trips and omits defaults", () => {
    const f = parseFilters({ make: "toyota", sort: "price_desc", page: "2" });
    expect(filtersToQuery(f)).toBe("?make=toyota&sort=price_desc&page=2");
    expect(parseFilters(Object.fromEntries(new URLSearchParams(filtersToQuery(f))))).toEqual(f);
    expect(filtersToQuery(parseFilters({}))).toBe("");
  });
  it("applies overrides", () => {
    expect(filtersToQuery(parseFilters({ make: "toyota", page: "4" }), { page: 1 })).toBe("?make=toyota");
  });
});

describe("safeTerm", () => {
  it("removes filter syntax characters", () => {
    expect(safeTerm("pra,do(%)")).toBe("pra do");
  });
});

describe("ncpBlocked", () => {
  const ncp = { is_ncp: true, allowed_district_ids: [1, 2] };
  it("warns only for NCP ads outside the allowed districts", () => {
    expect(ncpBlocked(ncp, 5)).toBe(true);
    expect(ncpBlocked(ncp, 2)).toBe(false);
    expect(ncpBlocked(ncp, undefined)).toBe(false);
    expect(ncpBlocked({ is_ncp: false, allowed_district_ids: null }, 5)).toBe(false);
    expect(ncpBlocked({ is_ncp: true, allowed_district_ids: null }, 5)).toBe(false);
  });
});

describe("vehicle type filter", () => {
  it("keeps a valid type and drops anything else", () => {
    expect(parseFilters({ type: "bike" }).type).toBe("bike");
    expect(parseFilters({ type: "boat" }).type).toBeUndefined();
  });
  it("survives a round trip and is not counted as a filter", () => {
    const f = parseFilters({ type: "bike" });
    expect(filtersToQuery(f)).toBe("?type=bike");
    expect(activeFilterCount(f)).toBe(0);
  });
});
