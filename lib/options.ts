import type { BodyType, Drive, Fuel, RegistrationArea, Transmission } from "./types";
import type { Locale } from "./i18n";

type Labels<K extends string> = Record<K, { en: string; ur: string }>;

export const FUELS: Labels<Fuel> = {
  petrol: { en: "Petrol", ur: "پٹرول" },
  diesel: { en: "Diesel", ur: "ڈیزل" },
  hybrid: { en: "Hybrid", ur: "ہائبرڈ" },
  electric: { en: "Electric", ur: "الیکٹرک" },
  cng: { en: "CNG", ur: "سی این جی" },
  lpg: { en: "LPG", ur: "ایل پی جی" },
};

export const TRANSMISSIONS: Labels<Transmission> = {
  manual: { en: "Manual", ur: "مینوئل" },
  automatic: { en: "Automatic", ur: "آٹومیٹک" },
};

export const BODY_TYPES: Labels<BodyType> = {
  suv: { en: "SUV", ur: "ایس یو وی" },
  jeep: { en: "Jeep", ur: "جیپ" },
  pickup: { en: "Pickup", ur: "پک اپ" },
  sedan: { en: "Sedan", ur: "سیڈان" },
  hatchback: { en: "Hatchback", ur: "ہیچ بیک" },
  van: { en: "Van", ur: "وین" },
  crossover: { en: "Crossover", ur: "کراس اوور" },
  coupe: { en: "Coupe", ur: "کوپے" },
  truck: { en: "Truck", ur: "ٹرک" },
  other: { en: "Other", ur: "دیگر" },
  bike: { en: "Motorbike", ur: "موٹر سائیکل" },
};

export const DRIVES: Labels<Drive> = {
  "4wd": { en: "4WD", ur: "فور وہیل ڈرائیو" },
  "2wd": { en: "2WD", ur: "ٹو وہیل ڈرائیو" },
};

export const REGISTRATION_AREAS: Labels<RegistrationArea> = {
  gb: { en: "Gilgit-Baltistan", ur: "گلگت بلتستان" },
  kp: { en: "Khyber Pakhtunkhwa", ur: "خیبر پختونخوا" },
  punjab: { en: "Punjab", ur: "پنجاب" },
  islamabad: { en: "Islamabad", ur: "اسلام آباد" },
  sindh: { en: "Sindh", ur: "سندھ" },
  balochistan: { en: "Balochistan", ur: "بلوچستان" },
  ajk: { en: "Azad Kashmir", ur: "آزاد کشمیر" },
  none: { en: "Not registered", ur: "غیر رجسٹرڈ" },
};

export const keysOf = <K extends string>(labels: Labels<K>) => Object.keys(labels) as K[];

export function label<K extends string>(labels: Labels<K>, key: K, locale: Locale) {
  return labels[key]?.[locale] ?? key;
}

/** Pick the en/ur field of a reference row: name(town, "ur") -> town.name_ur */
export function localName(row: { name_en: string; name_ur: string }, locale: Locale) {
  return locale === "ur" ? row.name_ur : row.name_en;
}

export const MIN_YEAR = 1960;
export const maxYear = () => new Date().getFullYear() + 1;
export const MAX_PHOTOS = 12;
/** An ad cannot be submitted with fewer. */
export const MIN_PHOTOS = 3;
