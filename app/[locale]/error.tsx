"use client";

import { useParams } from "next/navigation";

const TEXT = {
  en: { title: "Something went wrong", body: "Please try again. If it keeps happening, come back in a few minutes.", retry: "Try again" },
  ur: { title: "کچھ غلط ہو گیا", body: "براہِ کرم دوبارہ کوشش کریں۔ اگر مسئلہ رہے تو کچھ دیر بعد آئیں۔", retry: "دوبارہ کوشش کریں" },
};

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { locale } = useParams<{ locale: string }>();
  const t = locale === "ur" ? TEXT.ur : TEXT.en;
  return (
    <div className="space-y-3 py-10 text-center">
      <h1 className="text-xl font-bold">{t.title}</h1>
      <p className="text-stone-600">{t.body}</p>
      <button onClick={reset} className="rounded-lg bg-brand px-5 py-3 font-semibold text-white">{t.retry}</button>
    </div>
  );
}
