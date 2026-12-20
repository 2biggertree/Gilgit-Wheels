import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === "node_modules" || f.startsWith(".")) return [];
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts") ? [p] : [];
  });
}

/**
 * Embedding a table that is linked in more than one way (listings and profiles: owner and
 * favourites; orders and profiles: buyer and decider; orders and dealers: buyer's dealer and
 * plans) makes the database API refuse the request at run time. Name the relationship:
 * profiles!listings_owner_id_fkey(...), never a bare profiles(...) after listings/orders/dealers.
 */
describe("ambiguous embeds", () => {
  it("names the relationship when embedding profiles or dealers in admin queries", () => {
    const bad: string[] = [];
    for (const f of [...files("app"), ...files("components"), ...files("lib")]) {
      readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        if (/[\s,"']profiles\(|[\s,"']dealers\(/.test(line) && /select|"[a-z_, ]*\(/.test(line) && !/!\w+_fkey/.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    // admin_log has a single link to profiles, so a bare embed is fine there
    expect(bad.filter((l) => !l.includes("admin_log") && !l.includes("at, profiles(email)"))).toEqual([]);
  });
});
