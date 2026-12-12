// Kept outside lib/actions: a "use server" file may only export async functions,
// so the browser cannot import plain values from it.
export const REPORT_REASONS = ["fake", "stolen", "wrong_status", "wrong_price", "sold", "scam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
