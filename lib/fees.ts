/** Fee bands for a new ad, cheapest first. An ad pays the first band whose `below` its price is under; the last band has none. */
export type FeeTier = { below: number | null; fee: number };

export const DEFAULT_FEE_TIERS: FeeTier[] = [
  { below: 1_000_000, fee: 500 },
  { below: 2_000_000, fee: 650 },
  { below: 4_000_000, fee: 800 },
  { below: null, fee: 999 },
];

/** The ad_fee_tiers setting is free-form JSON; read it defensively (the database does the same). */
export function parseTiers(value: unknown): FeeTier[] {
  if (!Array.isArray(value)) return DEFAULT_FEE_TIERS;
  const tiers = value.map((v) => {
    const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return { below: typeof r.below === "number" ? r.below : null, fee: typeof r.fee === "number" ? r.fee : NaN };
  });
  return tiers.length > 0 && tiers.every((t) => Number.isFinite(t.fee)) ? tiers : DEFAULT_FEE_TIERS;
}

export function feeFor(pricePkr: number, tiers: FeeTier[]): number {
  return (tiers.find((t) => t.below === null || pricePkr < t.below) ?? tiers[tiers.length - 1]).fee;
}
