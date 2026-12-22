import { describe, expect, it } from "vitest";
import { addDays, estimateTotal, inclusiveDays, pakistanToday } from "./rentals";

describe("rental dates and prices", () => {
  it("counts both end days", () => {
    expect(inclusiveDays("2026-07-01", "2026-07-01")).toBe(1);
    expect(inclusiveDays("2026-07-01", "2026-07-07")).toBe(7);
    expect(inclusiveDays("2026-02-27", "2026-03-02")).toBe(4);
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("uses the weekly price from 7 days only when there is one", () => {
    expect(estimateTotal(3, 10000, 9000)).toBe(30000);
    expect(estimateTotal(7, 10000, 9000)).toBe(63000);
    expect(estimateTotal(7, 10000, null)).toBe(70000);
  });
  it("finds Pakistan's date, which is ahead of UTC", () => {
    expect(pakistanToday(new Date("2026-07-01T20:00:00Z"))).toBe("2026-07-02");
    expect(pakistanToday(new Date("2026-07-01T18:59:00Z"))).toBe("2026-07-01");
  });
});
