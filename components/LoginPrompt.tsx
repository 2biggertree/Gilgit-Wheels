import Link from "next/link";
import type { Locale } from "@/lib/i18n";

export function LoginPrompt({ locale, next, text, button }: { locale: Locale; next: string; text: string; button: string }) {
  return (
    <div className="space-y-4 rounded-lg border border-stone-200 bg-white p-5">
      <p>{text}</p>
      <Link
        href={`/${locale}/login?next=${encodeURIComponent(next)}`}
        className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white"
      >
        {button}
      </Link>
    </div>
  );
}
