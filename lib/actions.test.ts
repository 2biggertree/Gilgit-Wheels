import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Importing a plain value from a "use server" file compiles fine but crashes the page in the browser.
describe('"use server" files', () => {
  const dir = new URL("./actions/", import.meta.url);
  it.each(readdirSync(dir).filter((f) => f.endsWith(".ts")))("%s exports only async functions and types", (file) => {
    const source = readFileSync(new URL(file, dir), "utf8");
    const bad = source.match(/^export (?!async function|type |interface ).*$/gm);
    expect(bad).toBeNull();
  });
});
