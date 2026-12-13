/**
 * URL name for a dealer page. The random suffix keeps two "Karakoram Motors"
 * apart, and names written only in Urdu still get a usable address.
 */
export function dealerSlug(name: string, suffix: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
  return `${base || "dealer"}-${suffix}`;
}
