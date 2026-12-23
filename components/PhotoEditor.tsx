"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { resizePhoto, extFor, type Resized } from "@/lib/images";
import { updatePhotos } from "@/lib/actions/listings";
import { fill } from "@/lib/i18n";
import { photoUrl } from "@/lib/format";
import { MAX_PHOTOS, MIN_PHOTOS } from "@/lib/options";
import type { PhotoRef } from "@/lib/validation";
import type { ListingPhoto } from "@/lib/types";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type Item =
  | { key: string; preview: string; saved: ListingPhoto }
  | { key: string; preview: string; main: Resized; thumb: Resized; hash: string };

const fromSaved = (p: ListingPhoto): Item => ({ key: p.path, preview: photoUrl(p.thumb_path), saved: p });

/** Add, remove and reorder the photos of an existing ad, then save them in one go. */
export function PhotoEditor({
  listingId,
  userId,
  initial,
  t,
  errorsT,
}: {
  listingId: string;
  userId: string;
  initial: ListingPhoto[];
  t: Dictionary["post"];
  errorsT: Dictionary["errors"];
}) {
  const [items, setItems] = useState<Item[]>(() => initial.map(fromSaved));
  const [dirty, setDirty] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Free preview URLs of new photos when leaving the page.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(
    () => () => itemsRef.current.forEach((i) => "main" in i && URL.revokeObjectURL(i.preview)),
    [],
  );

  function change(next: (list: Item[]) => Item[]) {
    setItems(next);
    setDirty(true);
    setMessage(null);
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setProcessing(true);
    for (const file of Array.from(files).slice(0, MAX_PHOTOS - items.length)) {
      try {
        const { main, thumb, hash } = await resizePhoto(file);
        change((list) => [...list, { key: crypto.randomUUID(), preview: URL.createObjectURL(thumb.blob), main, thumb, hash }]);
      } catch {
        setMessage({ ok: false, text: t.photos.failed });
      }
    }
    setProcessing(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function save() {
    if (items.length < MIN_PHOTOS) return setMessage({ ok: false, text: t.photos.needOne });
    const supabase = getSupabaseBrowser();
    if (!supabase) return setMessage({ ok: false, text: errorsT.NOT_SIGNED_IN });
    setBusy(true);
    setMessage(null);

    const refs: PhotoRef[] = [];
    const total = items.filter((i) => "main" in i).length;
    let uploaded = 0;
    for (const [position, item] of items.entries()) {
      if ("saved" in item) {
        refs.push({ ...item.saved, position });
        continue;
      }
      const base = `${userId}/${listingId}/${crypto.randomUUID()}`;
      const main = `${base}.${extFor(item.main.type)}`;
      const thumb = `${base}_t.${extFor(item.thumb.type)}`;
      for (const [path, img] of [[main, item.main], [thumb, item.thumb]] as const) {
        const { error } = await supabase.storage
          .from("listing-photos")
          .upload(path, img.blob, { contentType: img.type, cacheControl: "31536000", upsert: false });
        if (error) {
          setBusy(false);
          setProgress(null);
          return setMessage({ ok: false, text: errorsT.UPLOAD });
        }
      }
      refs.push({ position, path: main, thumb_path: thumb, width: item.main.width, height: item.main.height, phash: item.hash || null });
      uploaded += 1;
      setProgress(fill(t.photos.uploading, { n: String(uploaded), total: String(total) }));
    }

    setProgress(null);
    const res = await updatePhotos(listingId, refs);
    setBusy(false);
    if (!res.ok) return setMessage({ ok: false, text: errorsT[res.code] ?? errorsT.GENERIC });
    setItems(refs.map(fromSaved));
    setDirty(false);
    setMessage({ ok: true, text: res.status === "live" ? t.photos.saved : t.photos.requeued });
  }

  const small = "rounded px-1.5 py-1 text-xs font-medium disabled:opacity-60";
  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <h2 className="font-semibold">{t.steps.photos}</h2>
      <p className="text-sm text-stone-500">{t.photos.changeNote}</p>
      <ul className="grid grid-cols-3 gap-2">
        {items.map((item, i) => (
          <li key={item.key} className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- local previews and pre-sized thumbnails */}
            <img src={item.preview} alt="" className="aspect-[4/3] w-full rounded bg-stone-100 object-cover" />
            <div className="flex flex-wrap items-center justify-between gap-1">
              {i === 0 ? (
                <span className="text-xs font-semibold text-brand">{t.photos.cover}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  className={`${small} text-brand underline`}
                  onClick={() => change((l) => [l[i], ...l.filter((_, j) => j !== i)])}
                >
                  {t.photos.makeCover}
                </button>
              )}
              <button
                type="button"
                disabled={busy || items.length === 1}
                className={`${small} text-red-700`}
                onClick={() => {
                  if ("main" in item) URL.revokeObjectURL(item.preview);
                  change((l) => l.filter((x) => x.key !== item.key));
                }}
              >
                {t.photos.remove}
              </button>
            </div>
          </li>
        ))}
      </ul>

      <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || processing || items.length >= MAX_PHOTOS}
          onClick={() => fileInput.current?.click()}
          className="rounded-lg border border-stone-300 px-4 py-2 font-medium disabled:opacity-60"
        >
          {processing ? t.photos.processing : t.photos.add}
        </button>
        {dirty && (
          <button
            type="button"
            disabled={busy || processing}
            onClick={save}
            className="rounded-lg bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            {busy ? (progress ?? t.saving) : t.photos.save}
          </button>
        )}
      </div>
      {message && (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-700"}`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
