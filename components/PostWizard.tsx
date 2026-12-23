"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { resizePhoto, extFor, type Resized } from "@/lib/images";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import { createListing, updateListing } from "@/lib/actions/listings";
import { createAssistedListing } from "@/lib/actions/assisted";
import { ClaimShare } from "@/components/admin/ClaimShare";
import { fill, type Locale } from "@/lib/i18n";
import {
  BODY_TYPES, DRIVES, FUELS, REGISTRATION_AREAS, TRANSMISSIONS, MAX_PHOTOS, MIN_PHOTOS, MIN_YEAR,
  keysOf, label, localName, maxYear,
} from "@/lib/options";
import { formatPrice, formatRupees, lacToPkr } from "@/lib/format";
import { normalizePkMobile } from "@/lib/phone";
import { feeFor, type FeeTier } from "@/lib/fees";
import type { ListingErrorCode, ListingFields, PhotoRef } from "@/lib/validation";
import type { ReferenceData, VehicleKind } from "@/lib/types";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type FormState = Record<keyof Omit<ListingFields, "negotiable">, string> & { negotiable: boolean };

const EMPTY: FormState = {
  make_id: "", model_id: "", variant: "", year: "", mileage_km: "", engine_cc: "",
  fuel: "", transmission: "", body_type: "", drive: "", colour: "",
  price_pkr: "", negotiable: true, town_id: "", paperwork_status: "", registration_area: "",
  chassis_no: "", description: "",
};

type Photo = { key: string; preview: string; main: Resized; thumb: Resized; hash: string };

type Props = {
  locale: Locale;
  userId: string;
  /** WhatsApp number already saved on the seller's profile (new ads only). */
  initialWhatsapp?: string;
  /** The seller's town from sign-up, pre-selected on new ads. */
  initialTownId?: number;
  reference: ReferenceData;
  t: Dictionary["post"];
  errorsT: Dictionary["errors"];
  /** Fee bands for a new ad; null when this seller posts free (plan dealers, staff). */
  feeTiers?: FeeTier[] | null;
  /** Staff posting for a seller (admin > Assisted listing). */
  assisted?: boolean;
  /** Present when editing an existing ad. */
  edit?: { id: string; initial: ListingFields; requeueNote: string };
};

type Draft = {
  listingId: string;
  form: FormState;
  kind: VehicleKind;
  whatsapp: string;
  sellerName: string;
  stepIndex: number;
  photos: Omit<Photo, "preview">[];
};

const STEPS = ["photos", "vehicle", "paperwork", "price", "review"] as const;
type Step = (typeof STEPS)[number];
type FieldKey = keyof FormState | "whatsapp";

const REQUIRED: Record<Step, FieldKey[]> = {
  photos: [],
  vehicle: ["make_id", "model_id", "year", "fuel", "transmission", "body_type", "drive"],
  paperwork: ["paperwork_status", "registration_area"],
  price: ["price_pkr", "town_id"],
  review: [],
};

function fromInitial(initial: ListingFields): FormState {
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  return {
    make_id: s(initial.make_id), model_id: s(initial.model_id), variant: s(initial.variant),
    year: s(initial.year), mileage_km: s(initial.mileage_km), engine_cc: s(initial.engine_cc),
    fuel: s(initial.fuel), transmission: s(initial.transmission), body_type: s(initial.body_type),
    drive: s(initial.drive), colour: s(initial.colour),
    price_pkr: s(initial.price_pkr / 100_000), negotiable: initial.negotiable,
    town_id: s(initial.town_id), paperwork_status: s(initial.paperwork_status),
    registration_area: s(initial.registration_area), chassis_no: s(initial.chassis_no),
    description: s(initial.description),
  };
}

function toFields(f: FormState): ListingFields {
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  return {
    make_id: Number(f.make_id),
    model_id: Number(f.model_id),
    variant: f.variant.trim() || null,
    year: Number(f.year),
    mileage_km: num(f.mileage_km),
    engine_cc: num(f.engine_cc),
    fuel: f.fuel as ListingFields["fuel"],
    transmission: f.transmission as ListingFields["transmission"],
    body_type: f.body_type as ListingFields["body_type"],
    drive: f.drive as ListingFields["drive"],
    colour: f.colour.trim() || null,
    price_pkr: lacToPkr(Number(f.price_pkr)),
    negotiable: f.negotiable,
    town_id: Number(f.town_id),
    paperwork_status: f.paperwork_status,
    registration_area: f.registration_area as ListingFields["registration_area"],
    chassis_no: f.chassis_no.trim() || null,
    description: f.description.trim() || null,
  };
}

/** Upload with a small concurrency limit: two at a time suits 3G. */
async function runLimited<T>(items: T[], limit: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i], i);
      }
    }),
  );
}

export function PostWizard({ locale, userId, initialWhatsapp = "", initialTownId, reference, t, errorsT, feeTiers, assisted, edit }: Props) {
  const router = useRouter();
  const steps: Step[] = edit ? STEPS.filter((s) => s !== "photos") : [...STEPS];
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];

  const [form, setForm] = useState<FormState>(
    edit ? fromInitial(edit.initial) : { ...EMPTY, town_id: initialTownId ? String(initialTownId) : "" },
  );
  const [missing, setMissing] = useState<Set<FieldKey>>(new Set());
  const [whatsapp, setWhatsapp] = useState(initialWhatsapp);
  const [sellerName, setSellerName] = useState("");
  const [nameMissing, setNameMissing] = useState(false);
  const [claim, setClaim] = useState<{ id: string; token: string; name: string; phone: string } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [processing, setProcessing] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; status: string } | null>(null);
  // New ads need a chassis number; an older ad that never had one may still be edited.
  const chassisRequired = !edit || !!edit.initial.chassis_no;
  // The ad's id is fixed up front so that sending it again after a dropped connection cannot make a second ad.
  const [listingId, setListingId] = useState(() => crypto.randomUUID());
  const [draftReady, setDraftReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Free preview URLs when photos go away.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  const clearMissing = (key: FieldKey) =>
    setMissing((m) => {
      if (!m.has(key)) return m;
      const next = new Set(m);
      next.delete(key);
      return next;
    });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setMissing((m) => {
      if (!m.has(key)) return m;
      const next = new Set(m);
      next.delete(key);
      return next;
    });
  };

  const [kind, setKind] = useState<VehicleKind>(edit?.initial.body_type === "bike" ? "bike" : "car");
  const isBike = kind === "bike";
  const models = useMemo(
    () => reference.models.filter((m) => m.kind === kind && String(m.make_id) === form.make_id),
    [reference.models, form.make_id, kind],
  );
  const makes = useMemo(
    () => reference.makes.filter((mk) => reference.models.some((m) => m.make_id === mk.id && m.kind === kind)),
    [reference.makes, reference.models, kind],
  );

  /** Bikes have no body type or 4WD, so those are filled in for the seller. */
  function chooseKind(next: VehicleKind) {
    if (next === kind) return;
    setKind(next);
    setMissing(new Set());
    setForm((f) => ({
      ...f, make_id: "", model_id: "", fuel: "", transmission: "",
      body_type: next === "bike" ? "bike" : "", drive: next === "bike" ? "2wd" : "",
    }));
  }
  const status = reference.paperwork.find((p) => p.code === form.paperwork_status);
  const allowedTowns = useMemo(() => {
    const allowed = status?.allowed_district_ids;
    return allowed ? reference.towns.filter((tw) => allowed.includes(tw.district_id)) : reference.towns;
  }, [reference.towns, status]);

  /** Text/select change. Keeps dependent fields consistent. */
  function onFieldChange(key: Exclude<keyof FormState, "negotiable">, value: string) {
    set(key, value);
    if (key === "make_id") set("model_id", "");
    if (key === "paperwork_status") {
      // A new paperwork status may not be allowed in the chosen town: clear it.
      const allowed = reference.paperwork.find((p) => p.code === value)?.allowed_district_ids;
      const town = reference.towns.find((tw) => String(tw.id) === form.town_id);
      if (allowed && town && !allowed.includes(town.district_id)) set("town_id", "");
    }
  }

  // ------------------------------------------------------------ draft (new ads only)
  const draftKey = edit ? null : `${assisted ? "assisted" : "ad"}:${userId}`;

  useEffect(() => {
    if (!draftKey) return;
    let cancelled = false;
    void loadDraft<Draft>(draftKey).then((d) => {
      if (cancelled) return;
      if (d) {
        setListingId(d.listingId);
        setForm(d.form);
        setKind(d.kind);
        setWhatsapp(d.whatsapp);
        setSellerName(d.sellerName);
        setStepIndex(d.stepIndex);
        setPhotos(d.photos.map((p) => ({ ...p, preview: URL.createObjectURL(p.thumb.blob) })));
        setRestored(true);
      }
      setDraftReady(true);
    });
    return () => { cancelled = true; };
  }, [draftKey]);

  const started = photos.length > 0 || !!form.make_id || !!form.description;
  useEffect(() => {
    if (!draftKey || !draftReady || !started || done || claim) return;
    const timer = setTimeout(() => {
      void saveDraft<Draft>(draftKey, {
        listingId, form, kind, whatsapp, sellerName, stepIndex,
        photos: photos.map(({ key, main, thumb, hash }) => ({ key, main, thumb, hash })),
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [draftKey, draftReady, started, done, claim, listingId, form, kind, whatsapp, sellerName, stepIndex, photos]);

  async function discardDraft() {
    if (draftKey) await clearDraft(draftKey);
    window.location.reload();
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setProcessing(true);
    setPhotoError(false);
    const room = MAX_PHOTOS - photos.length;
    // One at a time: low-end phones run out of memory decoding several 12 MP photos at once.
    for (const file of Array.from(files).slice(0, room)) {
      try {
        const { main, thumb, hash } = await resizePhoto(file);
        const photo: Photo = { key: crypto.randomUUID(), preview: URL.createObjectURL(thumb.blob), main, thumb, hash };
        setPhotos((p) => [...p, photo]);
      } catch {
        setPhotoError(true);
      }
    }
    setProcessing(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  function removePhoto(key: string) {
    setPhotos((p) => {
      const gone = p.find((x) => x.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return p.filter((x) => x.key !== key);
    });
  }

  function makeCover(key: string) {
    setPhotos((p) => [...p.filter((x) => x.key === key), ...p.filter((x) => x.key !== key)]);
  }

  function validateStep(s: Step) {
    if (s === "photos") return photos.length >= MIN_PHOTOS;
    const blank: FieldKey[] = REQUIRED[s].filter((k) =>
      k === "whatsapp" ? false : String(form[k]).trim() === "",
    );
    if (s === "paperwork" && chassisRequired && !/[A-Za-z0-9]/.test(form.chassis_no)) blank.push("chassis_no");
    if (s === "price" && !edit && !normalizePkMobile(whatsapp)) blank.push("whatsapp");
    if (s === "price" && assisted) {
      setNameMissing(!sellerName.trim());
      if (!sellerName.trim()) blank.push("whatsapp");
    }
    if (s === "price" && form.price_pkr && !(Number(form.price_pkr) > 0)) blank.push("price_pkr");
    setMissing(new Set(blank));
    return blank.length === 0;
  }

  function go(delta: number) {
    if (delta > 0 && !validateStep(step)) {
      setError(step === "photos" ? fill(t.photos.hint, { min: String(MIN_PHOTOS), max: String(MAX_PHOTOS) }) : t.fixErrors);
      return;
    }
    setError(null);
    setStepIndex((i) => Math.max(0, Math.min(steps.length - 1, i + delta)));
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const showError = (code: ListingErrorCode | "UPLOAD") => setError(errorsT[code] ?? errorsT.GENERIC);

  async function submit() {
    for (const s of steps) {
      if (!validateStep(s)) {
        setStepIndex(steps.indexOf(s));
        setError(t.fixErrors);
        return;
      }
    }
    setBusy(true);
    setError(null);
    const fields = toFields(form);

    if (edit) {
      const res = await updateListing(edit.id, fields);
      setBusy(false);
      if (!res.ok) return showError(res.code);
      setDone({ id: edit.id, status: res.status });
      return;
    }

    const supabase = getSupabaseBrowser();
    if (!supabase) {
      setBusy(false);
      return showError("NOT_SIGNED_IN");
    }

    const id = listingId;
    const refs: PhotoRef[] = [];
    let uploaded = 0;
    try {
      await runLimited(photos, 2, async (photo, position) => {
        const base = `${userId}/${id}/${photo.key}`;
        const main = `${base}.${extFor(photo.main.type)}`;
        const thumb = `${base}_t.${extFor(photo.thumb.type)}`;
        for (const [path, img] of [[main, photo.main], [thumb, photo.thumb]] as const) {
          const { error: upErr } = await supabase.storage
            .from("listing-photos")
            .upload(path, img.blob, { contentType: img.type, cacheControl: "31536000", upsert: false });
          // "Already exists" is a photo that got through on an earlier try.
          if (upErr && !/already exists/i.test(upErr.message)) throw upErr;
        }
        refs.push({ position, path: main, thumb_path: thumb, width: photo.main.width, height: photo.main.height, phash: photo.hash || null });
        uploaded += 1;
        setProgress(fill(t.photos.uploading, { n: String(uploaded), total: String(photos.length) }));
      });
    } catch {
      setBusy(false);
      setProgress(null);
      return showError("UPLOAD");
    }

    setProgress(null);
    const ordered = refs.sort((x, y) => x.position - y.position);
    try {
      if (assisted) {
        const made = await createAssistedListing({ ...fields, chassis_no: fields.chassis_no ?? "", whatsapp, sellerName, id, photos: ordered });
        setBusy(false);
        if (!made.ok) return failed(made.code);
        if (draftKey) await clearDraft(draftKey);
        return setClaim({ id: made.id, token: made.token, name: made.name, phone: made.phone });
      }
      const res = await createListing({ ...fields, chassis_no: fields.chassis_no ?? "", whatsapp, id, photos: ordered });
      setBusy(false);
      if (!res.ok) return failed(res.code);
      if (draftKey) await clearDraft(draftKey);
      // A new ad pays its fee first: straight to the payment page.
      if (res.payOrder) return router.push(`/${locale}/pay/${res.payOrder}`);
      setDone({ id: res.id, status: res.status });
    } catch {
      // The connection dropped: the draft is safe and the same id is sent next time.
      setBusy(false);
      showError("UPLOAD");
    }
  }

  /** A refused ad may have left a deleted row behind, so the next try uses a fresh id. */
  function failed(code: ListingErrorCode) {
    if (code === "GENERIC") setListingId(crypto.randomUUID());
    showError(code);
  }

  // ---------------------------------------------------------------- render

  if (claim) {
    return (
      <div className="space-y-4 rounded-lg border border-brand/30 bg-brand-soft p-5 text-brand-dark">
        <p className="font-semibold">{t.assisted.done}</p>
        <ClaimShare locale={locale} listingId={claim.id} token={claim.token} name={claim.name} phone={claim.phone} t={t.assisted} />
        <div className="flex flex-wrap gap-3">
          <Link href={`/${locale}/listing/${claim.id}`} className="rounded-lg border border-brand px-4 py-2 font-semibold">{t.viewAd}</Link>
          <a href={`/${locale}/admin/assisted`} className="rounded-lg bg-brand px-4 py-2 font-semibold text-white">{t.assisted.another}</a>
        </div>
      </div>
    );
  }

  if (done) {
    const live = done.status === "live";
    return (
      <div className="space-y-4 rounded-lg border border-brand/30 bg-brand-soft p-5 text-brand-dark">
        <p className="font-semibold">{live ? t.successLive : t.successPending}</p>
        <div className="flex flex-wrap gap-3">
          {live && (
            <Link href={`/${locale}/listing/${done.id}`} className="rounded-lg bg-brand px-4 py-2 font-semibold text-white">
              {t.viewAd}
            </Link>
          )}
          <Link href={`/${locale}/my-ads`} className="rounded-lg border border-brand px-4 py-2 font-semibold">
            {t.goMyAds}
          </Link>
        </div>
      </div>
    );
  }

  const field = "block space-y-1";
  const control = (key: FieldKey) =>
    `w-full rounded-lg border bg-white px-3 py-2.5 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 ${
      missing.has(key) ? "border-red-500" : "border-stone-300"
    }`;
  // Plain render helpers (not components) so inputs keep focus between keystrokes.
  const labelEl = (text: string, optional?: boolean) => (
    <span className="font-medium">
      {text}
      {optional && <span className="ms-1 text-sm font-normal text-stone-500">({t.optional})</span>}
    </span>
  );
  const missingEl = (k: FieldKey) =>
    missing.has(k) ? <span className="block text-sm text-red-600">{t.required}</span> : null;

  const selectField = ({
    k, text, options, optional,
  }: { k: Exclude<keyof FormState, "negotiable">; text: string; options: { value: string; label: string }[]; optional?: boolean }) => (
    <label className={field}>
      {labelEl(text, optional)}
      <select value={form[k]} onChange={(e) => onFieldChange(k, e.target.value)} className={control(k)}>
        <option value="">{t.select}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {missingEl(k)}
    </label>
  );

  const textField = ({
    k, text, hint, optional, inputMode, dir,
  }: {
    k: Exclude<keyof FormState, "negotiable">; text: string; hint?: string; optional?: boolean;
    inputMode?: "numeric" | "decimal" | "text"; dir?: "ltr";
  }) => (
    <label className={field}>
      {labelEl(text, optional)}
      <input
        type="text"
        inputMode={inputMode}
        dir={dir}
        value={form[k]}
        onChange={(e) => onFieldChange(k, e.target.value)}
        className={control(k)}
      />
      {hint && <span className="block text-sm text-stone-500">{hint}</span>}
      {missingEl(k)}
    </label>
  );

  const opts = <K extends string>(labels: Record<K, { en: string; ur: string }>) =>
    keysOf(labels).map((k) => ({ value: k, label: label(labels, k, locale) }));

  const years = Array.from({ length: maxYear() - MIN_YEAR + 1 }, (_, i) => String(maxYear() - i));
  const priceLac = Number(form.price_pkr);
  const make = reference.makes.find((m) => String(m.id) === form.make_id);
  const model = reference.models.find((m) => String(m.id) === form.model_id);
  const town = reference.towns.find((tw) => String(tw.id) === form.town_id);

  return (
    <div ref={topRef} className="scroll-mt-20 space-y-5">
      {/* Progress */}
      <div>
        <p className="text-sm text-stone-500">
          {fill(t.stepOf, { n: String(stepIndex + 1), total: String(steps.length) })} · {t.steps[step]}
        </p>
        <div className="mt-2 flex gap-1">
          {steps.map((s, i) => (
            <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= stepIndex ? "bg-brand" : "bg-stone-200"}`} />
          ))}
        </div>
      </div>

      {edit && step === steps[0] && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {edit.requeueNote}
        </p>
      )}

      {restored && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950">
          <span>{t.draftRestored}</span>
          <button type="button" disabled={busy} onClick={discardDraft} className="font-semibold underline">{t.draftDiscard}</button>
        </p>
      )}

      {step === "photos" && (
        <section className="space-y-3">
          <p className="text-stone-600">{fill(t.photos.hint, { min: String(MIN_PHOTOS), max: String(MAX_PHOTOS) })}</p>
          <div className="grid grid-cols-3 gap-2">
            {photos.map((p, i) => (
              <figure key={p.key} className="relative overflow-hidden rounded-lg border border-stone-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                <img src={p.preview} alt="" className="aspect-[4/3] w-full object-cover" />
                {i === 0 ? (
                  <figcaption className="absolute inset-x-0 top-0 bg-brand/90 px-1 py-0.5 text-center text-xs text-white">
                    {t.photos.cover}
                  </figcaption>
                ) : (
                  <button type="button" onClick={() => makeCover(p.key)}
                    className="absolute inset-x-0 top-0 bg-black/50 px-1 py-0.5 text-xs text-white">
                    {t.photos.makeCover}
                  </button>
                )}
                <button type="button" onClick={() => removePhoto(p.key)}
                  className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-xs text-white">
                  {t.photos.remove}
                </button>
              </figure>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button type="button" disabled={processing} onClick={() => fileInput.current?.click()}
                className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-300 bg-white text-sm text-stone-600 disabled:opacity-60">
                <span className="text-2xl leading-none">+</span>
                {processing ? t.photos.processing : t.photos.add}
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          {photoError && <p className="text-sm text-red-600">{t.photos.failed}</p>}
        </section>
      )}

      {step === "vehicle" && (
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="grid grid-cols-2 gap-2 sm:col-span-2" role="group" aria-label={t.vehicleType}>
            {(["car", "bike"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => chooseKind(k)}
                className={`rounded-lg border px-3 py-3 font-semibold ${
                  kind === k ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"
                }`}
              >
                {t.kinds[k]}
              </button>
            ))}
          </div>
          {selectField({ k: "make_id", text: t.fields.make, options: makes.map((m) => ({ value: String(m.id), label: m.name })) })}
          {selectField({ k: "model_id", text: t.fields.model, options: models.map((m) => ({ value: String(m.id), label: m.name })) })}
          {textField({ k: "variant", text: t.fields.variant, hint: isBike ? undefined : t.fields.variantHint, optional: true, dir: "ltr" })}
          {selectField({ k: "year", text: t.fields.year, options: years.map((y) => ({ value: y, label: y })) })}
          {textField({ k: "mileage_km", text: t.fields.mileage, optional: true, inputMode: "numeric", dir: "ltr" })}
          {textField({ k: "engine_cc", text: t.fields.engine, optional: true, inputMode: "numeric", dir: "ltr" })}
          {selectField({ k: "fuel", text: t.fields.fuel, options: opts(FUELS).filter((o) => !isBike || o.value === "petrol" || o.value === "electric") })}
          {selectField({ k: "transmission", text: t.fields.transmission, options: opts(TRANSMISSIONS) })}
          {!isBike && selectField({ k: "body_type", text: t.fields.body, options: opts(BODY_TYPES).filter((o) => o.value !== "bike") })}
          {!isBike && selectField({ k: "drive", text: t.fields.drive, options: opts(DRIVES) })}
          {textField({ k: "colour", text: t.fields.colour, optional: true })}
        </section>
      )}

      {step === "paperwork" && (
        <section className="space-y-4">
          {selectField({ k: "paperwork_status", text: t.fields.paperwork, options: reference.paperwork.map((p) => ({ value: p.code, label: locale === "ur" ? p.label_ur : p.label_en })) })}
          {status && (
            <p className={`rounded-lg px-3 py-2 text-sm ${status.is_ncp ? "bg-amber-50 text-amber-900" : "bg-stone-100 text-stone-700"}`}>
              <span className="font-semibold">{t.paperworkNote}</span>{" "}
              {locale === "ur" ? status.drive_note_ur : status.drive_note_en}
            </p>
          )}
          {selectField({ k: "registration_area", text: t.fields.registration, options: opts(REGISTRATION_AREAS) })}
          {textField({ k: "chassis_no", text: t.fields.chassis, hint: t.fields.chassisHint, optional: !chassisRequired, dir: "ltr" })}
        </section>
      )}

      {step === "price" && (
        <section className="space-y-4">
          <label className={field}>
            {labelEl(t.fields.price)}
            <input type="text" inputMode="decimal" dir="ltr" value={form.price_pkr}
              onChange={(e) => set("price_pkr", e.target.value.replace(/[^\d.]/g, ""))} className={control("price_pkr")} />
            <span className="block text-sm text-stone-500">
              {priceLac > 0 ? <span className="ltr-nums">{formatRupees(lacToPkr(priceLac))}</span> : t.fields.priceHint}
            </span>
            {missingEl("price_pkr")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.negotiable} onChange={(e) => set("negotiable", e.target.checked)}
              className="size-5 accent-brand" />
            {t.fields.negotiable}
          </label>
          <label className={field}>
            {labelEl(t.fields.town)}
            <select value={form.town_id} onChange={(e) => set("town_id", e.target.value)} className={control("town_id")}>
              <option value="">{t.select}</option>
              {reference.districts.map((d) => {
                const towns = allowedTowns.filter((tw) => tw.district_id === d.id);
                return towns.length ? (
                  <optgroup key={d.id} label={localName(d, locale)}>
                    {towns.map((tw) => (
                      <option key={tw.id} value={tw.id}>{localName(tw, locale)}</option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
            {status?.allowed_district_ids && <span className="block text-sm text-stone-500">{t.townLimited}</span>}
            {missingEl("town_id")}
          </label>
          {assisted && (
            <label className={field}>
              {labelEl(t.assisted.sellerName)}
              <input type="text" autoComplete="off" maxLength={80} value={sellerName}
                onChange={(e) => { setSellerName(e.target.value); setNameMissing(false); }} className={`w-full rounded-lg border bg-white px-3 py-2.5 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 ${nameMissing ? "border-red-500" : "border-stone-300"}`} />
              {nameMissing && <span className="block text-sm text-red-600">{t.required}</span>}
            </label>
          )}
          {!edit && (
            <label className={field}>
              {labelEl(assisted ? t.assisted.sellerWhatsapp : t.fields.whatsapp)}
              <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="0300 1234567" value={whatsapp}
                onChange={(e) => { setWhatsapp(e.target.value); clearMissing("whatsapp"); }} className={control("whatsapp")} />
              {!assisted && <span className="block text-sm text-stone-500">{t.fields.whatsappHint}</span>}
              {missingEl("whatsapp")}
            </label>
          )}
          <label className={field}>
            {labelEl(t.fields.description, true)}
            <textarea rows={5} maxLength={4000} value={form.description} placeholder={t.fields.descriptionHint}
              onChange={(e) => set("description", e.target.value)} className={control("description")} />
          </label>
        </section>
      )}

      {step === "review" && (
        <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
          {photos[0] && (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview
            <img src={photos[0].preview} alt="" className="aspect-[4/3] w-full rounded-md object-cover" />
          )}
          <h2 className="text-lg font-bold">
            {[make?.name, model?.name, form.variant, form.year].filter(Boolean).join(" ")}
          </h2>
          {priceLac > 0 && <p className="text-xl font-bold text-brand-dark">{formatPrice(lacToPkr(priceLac), locale)}</p>}
          <p className="text-stone-600">
            {town && localName(town, locale)}
            {status && <> · {locale === "ur" ? status.label_ur : status.label_en}</>}
          </p>
          {!edit && <p className="text-sm text-stone-500">{photos.length} 📷</p>}
          {!edit && feeTiers && priceLac > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
              {fill(t.feeNote, { fee: formatRupees(feeFor(lacToPkr(priceLac), feeTiers)) })}
            </p>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}
      {progress && <p className="text-sm text-stone-600" aria-live="polite">{progress}</p>}

      <div className="flex gap-3">
        {stepIndex > 0 && (
          <button type="button" disabled={busy} onClick={() => go(-1)}
            className="flex-1 rounded-lg border border-stone-300 bg-white px-4 py-3 font-semibold disabled:opacity-60">
            {t.back}
          </button>
        )}
        {step !== "review" ? (
          <button type="button" disabled={processing} onClick={() => go(1)}
            className="flex-1 rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
            {t.next}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={submit}
            className="flex-1 rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
            {busy ? (edit ? t.saving : t.submitting) : edit ? t.save : t.submit}
          </button>
        )}
      </div>
    </div>
  );
}
