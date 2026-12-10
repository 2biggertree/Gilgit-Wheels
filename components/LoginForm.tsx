"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { fill, type Locale } from "@/lib/i18n";
import { formatPkMobile, normalizePkMobile } from "@/lib/phone";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type T = Dictionary["login"];

function errorKey(err: { status?: number; code?: string } | null): keyof T["errors"] {
  if (!err) return "generic";
  if (err.status === 429 || err.code === "over_sms_send_rate_limit" || err.code === "over_request_rate_limit") {
    return "rateLimited";
  }
  if (err.code === "otp_expired" || err.status === 403 || err.status === 401) return "invalidCode";
  return "generic";
}

/** Two steps: phone number -> SMS code. One account per number (Supabase Auth). */
export function LoginForm({ locale, t, configured }: { locale: Locale; t: T; configured: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [rawPhone, setRawPhone] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(configured ? null : t.errors.notConfigured);

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    const normalized = normalizePkMobile(rawPhone);
    if (!normalized) return setError(t.errors.invalidPhone);
    const supabase = getSupabaseBrowser();
    if (!supabase) return setError(t.errors.notConfigured);

    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({ phone: normalized });
    setBusy(false);
    if (err) return setError(t.errors[errorKey(err)]);
    setPhone(normalized);
    setStep("code");
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseBrowser();
    if (!supabase || !phone) return;
    if (!/^\d{6}$/.test(code)) return setError(t.errors.invalidCode);

    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ phone, token: code, type: "sms" });
    if (err) {
      setBusy(false);
      return setError(t.errors[errorKey(err)]);
    }
    // Return to the page that sent the user here (?next=/ur/post), same-site paths only.
    const next = new URLSearchParams(window.location.search).get("next");
    const safe = next && /^\/(en|ur)(\/[\w\-/]*)?$/.test(next) ? next : `/${locale}`;
    router.replace(safe);
    router.refresh();
  }

  const input =
    "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-lg outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
  const button =
    "w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60";

  return (
    <div className="space-y-4">
      {step === "phone" ? (
        <form onSubmit={sendCode} className="space-y-4" noValidate>
          <label className="block space-y-1">
            <span className="font-medium">{t.phoneLabel}</span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="0300 1234567"
              value={rawPhone}
              onChange={(e) => setRawPhone(e.target.value)}
              className={input}
            />
            <span className="block text-sm text-stone-500">{t.phoneHint}</span>
          </label>
          <button type="submit" disabled={busy || !configured} className={button}>
            {busy ? t.sending : t.sendCode}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-4" noValidate>
          <p className="text-stone-600">
            {fill(t.codeSentTo, { phone: "⁦" + formatPkMobile(phone!) + "⁩" })}
          </p>
          <label className="block space-y-1">
            <span className="font-medium">{t.codeLabel}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${input} tracking-[0.5em] text-center`}
              autoFocus
            />
          </label>
          <button type="submit" disabled={busy} className={button}>
            {busy ? t.verifying : t.verify}
          </button>
          <div className="flex justify-between text-sm">
            <button
              type="button"
              className="text-brand underline"
              onClick={() => {
                setStep("phone");
                setCode("");
                setError(null);
              }}
            >
              {t.changeNumber}
            </button>
            <button type="button" className="text-brand underline" disabled={busy} onClick={() => sendCode()}>
              {t.resend}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
