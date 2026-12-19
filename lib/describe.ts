import type { Locale } from "./i18n";
import { formatPrice, lacToPkr } from "./format";
import { BODY_TYPES, FUELS, TRANSMISSIONS, label, localName } from "./options";
import type { SearchFilters } from "./search";
import type { ReferenceData } from "./types";

type Words = { car: string; bike: string; dealer: string; private: string };

/** A saved search in plain words: ["Toyota Prado", "2015+", "up to 80 lac", "Gilgit"]. */
export function describeFilters(f: SearchFilters, ref: ReferenceData, locale: Locale, words: Words): string[] {
  const parts: string[] = [];
  if (f.type) parts.push(words[f.type]);
  if (f.q) parts.push(`“${f.q}”`);
  const make = ref.makes.find((m) => m.slug === f.make);
  const model = ref.models.find((m) => m.slug === f.model && (!make || m.make_id === make.id));
  if (make || model) parts.push([make?.name, model?.name].filter(Boolean).join(" "));
  if (f.yearMin && f.yearMax) parts.push(`${f.yearMin}–${f.yearMax}`);
  else if (f.yearMin) parts.push(`${f.yearMin}+`);
  else if (f.yearMax) parts.push(`–${f.yearMax}`);
  const price = (lac: number) => formatPrice(lacToPkr(lac), locale);
  if (f.priceMin != null && f.priceMax != null) parts.push(`${price(f.priceMin)} – ${price(f.priceMax)}`);
  else if (f.priceMin != null) parts.push(`${price(f.priceMin)}+`);
  else if (f.priceMax != null) parts.push(`≤ ${price(f.priceMax)}`);
  const place = ref.towns.find((t) => t.slug === f.town) ?? ref.districts.find((d) => d.slug === f.district);
  if (place) parts.push(localName(place, locale));
  if (f.body) parts.push(label(BODY_TYPES, f.body as keyof typeof BODY_TYPES, locale));
  if (f.fuel) parts.push(label(FUELS, f.fuel as keyof typeof FUELS, locale));
  if (f.transmission) parts.push(label(TRANSMISSIONS, f.transmission as keyof typeof TRANSMISSIONS, locale));
  const paper = ref.paperwork.find((p) => p.code === f.paperwork);
  if (paper) parts.push(locale === "ur" ? paper.label_ur : paper.label_en);
  if (f.seller) parts.push(words[f.seller]);
  return parts;
}
