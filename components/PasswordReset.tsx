"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Locale } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type T = Dictionary["reset"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const field =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-lg outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const button = "w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60";

function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{text}</p>;
}

/** Step 1: ask for the email and send the reset link. */
export function ForgotPasswordForm({ locale, t }: { locale: Locale; t: T }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) return setError(t.errors.invalidEmail);
    const supabase = getSupabaseBrowser();
    if (!supabase) return setError(t.errors.generic);
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: `${window.location.origin}/${locale}/reset-password`,
    });
    setBusy(false);
    if (err) return setError(err.status === 429 ? t.errors.rateLimited : t.errors.generic);
    setSent(true); // Same message whether or not the account exists.
  }

  return (
    <div className="space-y-4">
      {sent ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{t.sent}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <p className="text-stone-600">{t.forgotHint}</p>
          <input
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
          <button type="submit" disabled={busy} className={button}>{busy ? t.working : t.send}</button>
        </form>
      )}
      <Problem text={error} />
      <Link href={`/${locale}/login`} className="block text-center text-sm text-brand underline">{t.back}</Link>
    </div>
  );
}

/**
 * Step 2: the email link lands here with ?token_hash=. The token is only used
 * when the person presses Save, so mail scanners that open links cannot spend it.
 */
export function NewPasswordForm({ locale, t }: { locale: Locale; t: T }) {
  const router = useRouter();
  const verified = useRef(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 6) return setError(t.errors.weakPassword);
    const supabase = getSupabaseBrowser();
    if (!supabase) return setError(t.errors.generic);
    setBusy(true);
    setError(null);

    if (!verified.current) {
      const token = new URLSearchParams(window.location.search).get("token_hash");
      const { error: err } = token
        ? await supabase.auth.verifyOtp({ token_hash: token, type: "recovery" })
        : { error: new Error("no token") };
      if (err) {
        setBusy(false);
        return setError(t.errors.badLink);
      }
      verified.current = true;
    }

    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setBusy(false);
      if (err.code === "same_password") return setError(t.errors.samePassword);
      if (err.code === "weak_password") return setError(t.errors.weakPassword);
      return setError(t.errors.generic);
    }
    router.replace(`/${locale}`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className="block space-y-1">
          <span className="font-medium">{t.newLabel}</span>
          <input
            type="password"
            autoComplete="new-password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
          <span className="block text-sm text-stone-500">{t.newHint}</span>
        </label>
        <button type="submit" disabled={busy} className={button}>{busy ? t.working : t.save}</button>
      </form>
      <Problem text={error} />
      <Link href={`/${locale}/forgot-password`} className="block text-center text-sm text-brand underline">{t.again}</Link>
    </div>
  );
}
