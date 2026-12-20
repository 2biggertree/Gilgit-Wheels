/** Why an ad can be refused. The codes are stored in the database; sellers see the text in their language (dictionary reviewReasons). */
export const REVIEW_REASONS = [
  ["photos", "Photos need to be better"],
  ["details", "Details are wrong or missing"],
  ["price", "Price does not look right"],
  ["paperwork", "Paperwork status is unclear"],
  ["duplicate", "Copy of another ad"],
  ["not_allowed", "Not allowed on the site"],
  ["other", "Other (explain below)"],
] as const;

export type ReviewInfo = {
  chassis: { id: string; status: string; created_at: string; same_owner: boolean; title: string }[];
  photos: { id: string; status: string; created_at: string; same_owner: boolean; title: string; distance: number }[];
  seller: { joined: string; banned: boolean; ads: Record<string, number>; reports: number } | null;
};
