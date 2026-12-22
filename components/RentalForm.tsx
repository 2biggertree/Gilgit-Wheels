"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { resizePhoto, extFor, type Resized } from "@/lib/images";
import { createRental } from "@/lib/actions/rentals";
import { DRIVER_MODES, INCLUSIONS, VEHICLE_TYPES, type DriverMode, type Inclusion, type VehicleType } from "@/lib/rentals";
import { fill, type Locale } from "@/lib/i18n";
import { localName } from "@/lib/options";
import type { ReferenceData } from "@/lib/types";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type Photo = { key: string; preview: string; main: Resized; thumb: Resized };

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3";
const MAX = 12;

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

/** A rental partner adds a vehicle. It waits for staff review before tourists can see it. */
export function RentalForm({ locale, userId, reference, t }: { locale: Locale; userId: string; reference: ReferenceData; t: Dictionary["rentals"] }) {
  const f = t.form;
  const [makeId, setMakeId] = useState("");
  const [modelId, setModelId] = useState("");
  const [year, setYear] = useState("");
  const [type, setType] = useState<VehicleType>("suv_4x4");
  const [seats, setSeats] = useState("");
  const [mode, setMode] = useState<DriverMode>("with_driver");
  const [price, setPrice] = useState("");
  const [weekly, setWeekly] = useState("");
  const [incl, setIncl] = useState<Inclusion[]>([]);
  const [km, setKm] = useState("");
  const [towns, setTowns] = useState<number[]>([]);
  const [paperwork, setPaperwork] = useState("");
  const [rules, setRules] = useState("");
  const [cancellation, setCancellation] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const ncp = reference.paperwork.find((p) => p.code === paperwork)?.is_ncp ?? false;
  const models = reference.models.filter((m) => m.make_id === Number(makeId) && m.kind === "car");
  const thisYear = new Date().getFullYear();

  function pickPaperwork(code: string) {
    setPaperwork(code);
    // NCP vehicles are offered with a driver only.
    if (reference.paperwork.find((p) => p.code === code)?.is_ncp) setMode("with_driver");
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setProcessing(true);
    for (const file of Array.from(files).slice(0, MAX - photos.length)) {
      try {
        const { main, thumb } = await resizePhoto(file);
        setPhotos((p) => [...p, { key: crypto.randomUUID(), preview: URL.createObjectURL(thumb.blob), main, thumb }]);
      } catch {
        setError(t.errors.UPLOAD);
      }
    }
    setProcessing(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  const ready = makeId && modelId && year && seats && price && towns.length > 0 && paperwork && photos.length >= 3;

  async function submit() {
    setBusy(true);
    setError(null);
    const supabase = getSupabaseBrowser();
    if (!supabase) { setBusy(false); return setError(t.errors.NOT_SIGNED_IN); }
    const id = crypto.randomUUID();
    const refs: { path: string; thumb_path: string; width: number; height: number }[] = [];
    let uploaded = 0;
    try {
      await runLimited(photos, 2, async (photo, position) => {
        const base = `${userId}/r-${id}/${position}`;
        const main = `${base}.${extFor(photo.main.type)}`;
        const thumb = `${base}_t.${extFor(photo.thumb.type)}`;
        for (const [path, img] of [[main, photo.main], [thumb, photo.thumb]] as const) {
          const { error: upErr } = await supabase.storage.from("listing-photos").upload(path, img.blob, { contentType: img.type, cacheControl: "31536000", upsert: false });
          if (upErr) throw upErr;
        }
        refs[position] = { path: main, thumb_path: thumb, width: photo.main.width, height: photo.main.height };
        uploaded += 1;
        setProgress(fill(f.uploading, { n: String(uploaded), total: String(photos.length) }));
      });
    } catch {
      setBusy(false);
      setProgress(null);
      return setError(t.errors.UPLOAD);
    }
    setProgress(null);
    const res = await createRental({
      id, make_id: Number(makeId), model_id: Number(modelId), year: Number(year), vehicle_type: type, seats: Number(seats), driver_mode: mode,
      price_per_day: Number(price), weekly_price_per_day: weekly ? Number(weekly) : null, inclusions: incl, km_limit_per_day: km ? Number(km) : null,
      pickup_towns: towns, paperwork_status: paperwork, rules: rules.trim() || undefined, cancellation_policy: cancellation.trim() || undefined, photos: refs,
    });
    setBusy(false);
    if (!res.ok) return setError(t.errors[res.code] ?? t.errors.GENERIC);
    setDone(true);
  }

  if (done) {
    return (
      <div role="status" className="space-y-3 rounded-lg border border-brand/30 bg-brand-soft p-5 text-brand-dark">
        <p className="font-semibold">{f.done}</p>
        <Link href={`/${locale}/account/rentals`} className="inline-block underline">{f.back}</Link>
      </div>
    );
  }

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <p className="font-medium">{f.photos}</p>
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <figure key={p.key} className="relative overflow-hidden rounded-lg border border-stone-200 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={p.preview} alt="" className="aspect-[4/3] w-full object-cover" />
              <button type="button" onClick={() => { URL.revokeObjectURL(p.preview); setPhotos((x) => x.filter((y) => y.key !== p.key)); }} className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-xs text-white">{f.remove}</button>
            </figure>
          ))}
          {photos.length < MAX && (
            <button type="button" disabled={processing} onClick={() => fileInput.current?.click()} className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-300 bg-white text-sm text-stone-600 disabled:opacity-60">
              <span className="text-2xl leading-none">+</span>
              {processing ? f.processing : f.addPhotos}
            </button>
          )}
        </div>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1"><span className="font-medium">{f.make}</span>
          <select value={makeId} onChange={(e) => { setMakeId(e.target.value); setModelId(""); }} className={input}>
            <option value="">{f.choose}</option>
            {reference.makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
        <label className="space-y-1"><span className="font-medium">{f.model}</span>
          <select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={!makeId} className={input}>
            <option value="">{f.choose}</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
        <label className="space-y-1"><span className="font-medium">{f.year}</span>
          <input type="number" inputMode="numeric" min={1990} max={thisYear + 1} value={year} onChange={(e) => setYear(e.target.value)} className={input} dir="ltr" /></label>
        <label className="space-y-1"><span className="font-medium">{f.type}</span>
          <select value={type} onChange={(e) => setType(e.target.value as VehicleType)} className={input}>
            {VEHICLE_TYPES.map((k) => <option key={k} value={k}>{t.types[k]}</option>)}
          </select></label>
        <label className="space-y-1"><span className="font-medium">{f.seats}</span>
          <input type="number" inputMode="numeric" min={1} max={60} value={seats} onChange={(e) => setSeats(e.target.value)} className={input} dir="ltr" /></label>
        <label className="space-y-1"><span className="font-medium">{f.paperwork}</span>
          <select value={paperwork} onChange={(e) => pickPaperwork(e.target.value)} className={input}>
            <option value="">{f.choose}</option>
            {reference.paperwork.map((p) => <option key={p.code} value={p.code}>{locale === "ur" ? p.label_ur : p.label_en}</option>)}
          </select></label>
        <label className="space-y-1"><span className="font-medium">{f.mode}</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as DriverMode)} disabled={ncp} className={input}>
            {DRIVER_MODES.map((k) => <option key={k} value={k}>{t.modes[k]}</option>)}
          </select>
          {ncp && <span className="block text-xs text-stone-600">{f.ncpHint}</span>}</label>
        <label className="space-y-1"><span className="font-medium">{f.price}</span>
          <input type="number" inputMode="numeric" min={500} value={price} onChange={(e) => setPrice(e.target.value)} className={input} dir="ltr" /></label>
        <label className="space-y-1"><span className="font-medium">{f.weekly}</span>
          <input type="number" inputMode="numeric" min={500} value={weekly} onChange={(e) => setWeekly(e.target.value)} className={input} dir="ltr" /></label>
        <label className="space-y-1"><span className="font-medium">{f.km}</span>
          <input type="number" inputMode="numeric" min={10} value={km} onChange={(e) => setKm(e.target.value)} className={input} dir="ltr" /></label>
      </div>

      <fieldset className="space-y-1">
        <legend className="font-medium">{f.inclusions}</legend>
        {INCLUSIONS.map((k) => (
          <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={incl.includes(k)} onChange={() => setIncl((l) => toggle(l, k))} />{t.inclusions[k]}</label>
        ))}
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="font-medium">{f.towns}</legend>
        <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-stone-200 bg-white p-2">
          {reference.towns.map((x) => (
            <label key={x.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={towns.includes(x.id)} disabled={!towns.includes(x.id) && towns.length >= 12} onChange={() => setTowns((l) => toggle(l, x.id))} />{localName(x, locale)}</label>
          ))}
        </div>
      </fieldset>

      <label className="block space-y-1"><span className="font-medium">{f.rules}</span>
        <textarea value={rules} onChange={(e) => setRules(e.target.value)} maxLength={1000} rows={3} className={input} dir="auto" /></label>
      <label className="block space-y-1"><span className="font-medium">{f.cancellation}</span>
        <textarea value={cancellation} onChange={(e) => setCancellation(e.target.value)} maxLength={1000} rows={3} className={input} dir="auto" /></label>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {progress && <p role="status" className="text-sm text-stone-600">{progress}</p>}
      <button type="button" onClick={submit} disabled={busy || !ready} className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? f.submitting : f.submit}
      </button>
    </div>
  );
}
