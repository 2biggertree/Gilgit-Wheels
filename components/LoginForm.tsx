"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { type Locale } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type T = Dictionary["login"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 6;

function errorKey(err: { status?: number; code?: string } | null): keyof T["errors"] {
  if (!err) return "generic";
  if (err.code === "invalid_credentials") return "wrongLogin";
  if (err.code === "user_already_exists" || err.code === "email_exists") return "emailTaken";
  if (err.code === "weak_password") return "weakPassword";
  if (err.code === "email_not_confirmed") return "notConfirmed";
  if (err.status === 429) return "rateLimited";
  return "generic";
}

/** Email + password. One form; the user switches between logging in and creating an account. */
export function LoginForm({ locale, t, configured }: { locale: Locale; t: T; configured: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(configured ? null : t.errors.notConfigured);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) return setError(t.errors.invalidEmail);
    if (password.length < MIN_PASSWORD) return setError(t.errors.weakPassword);
    const supabase = getSupabaseBrowser();
    if (!supabase) return setError(t.errors.notConfigured);

    setBusy(true);
    setError(null);
    const result =
      mode === "signup"
        ? await supabase.auth.signUp({ email: address, password })
        : await supabase.auth.signInWithPassword({ email: address, password });
    if (result.error) {
      setBusy(false);
      return setError(t.errors[errorKey(result.error)]);
    }
    if (!result.data.session) {
      // Server still requires email confirmation: no session was issued.
      setBusy(false);
      return setError(t.errors.notConfirmed);
    }
    // Return to the page that sent the user here (?next=/ur/post), same-site paths only.
    const next = new URLSearchParams(window.location.search).get("next");
    const safe = next && /^\/(en|ur)(\/[\w\-/]*)?$/.test(next) ? next : `/${locale}`;
    router.replace(safe);
    router.refresh();
  }

  const input =
    "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-lg outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
  const signup = mode === "signup";

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className="block space-y-1">
          <span className="font-medium">{t.emailLabel}</span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">{t.passwordLabel}</span>
          <input
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
          {signup && <span className="block text-sm text-stone-500">{t.passwordHint}</span>}
        </label>
        {!signup && (
          <a href={`/${locale}/forgot-password`} className="block text-end text-sm text-brand underline">
            {t.forgot}
          </a>
        )}
        <button
          type="submit"
          disabled={busy || !configured}
          className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? t.working : signup ? t.signUp : t.logIn}
        </button>
      </form>

      <p className="text-center text-sm text-stone-600">
        {signup ? t.haveAccount : t.noAccount}{" "}
        <button
          type="button"
          className="text-brand underline"
          onClick={() => {
            setMode(signup ? "login" : "signup");
            setError(null);
          }}
        >
          {signup ? t.logIn : t.signUp}
        </button>
      </p>

      {signup && (
        <p className="text-center text-xs text-stone-500">
          {t.agreePrefix}{" "}
          <a href={`/${locale}/terms`} className="underline" target="_blank">{t.terms}</a> {t.and}{" "}
          <a href={`/${locale}/privacy`} className="underline" target="_blank">{t.privacy}</a>
          {t.agreeSuffix && <> {t.agreeSuffix}</>}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
