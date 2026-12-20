"use client";

import { PasswordInput } from "@/components/PasswordInput";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { fill, type Locale } from "@/lib/i18n";
import { localName } from "@/lib/options";
import { normalizePkMobile } from "@/lib/phone";
import type { District, Town } from "@/lib/types";
import type { Dictionary } from "@/app/[locale]/dictionaries";

type T = Dictionary["login"];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CODE = /^\d{6,10}$/;
const MIN_PASSWORD = 6;

function errorKey(err: { status?: number; code?: string } | null): keyof T["errors"] {
  if (!err) return "generic";
  if (err.code === "invalid_credentials") return "wrongLogin";
  if (err.code === "user_already_exists" || err.code === "email_exists") return "emailTaken";
  if (err.code === "weak_password") return "weakPassword";
  if (err.code === "email_not_confirmed") return "notConfirmed";
  if (err.code === "otp_expired") return "badCode";
  if (err.status === 429) return "rateLimited";
  return "generic";
}

const input =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-lg outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const primary = "w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60";

/**
 * Log in with email + password, or create an account. A new account gives name,
 * WhatsApp number and town, then confirms the email with a code (when the
 * server asks for confirmation).
 */
export function LoginForm({
  locale,
  t,
  configured,
  districts,
  towns,
}: {
  locale: Locale;
  t: T;
  configured: boolean;
  districts: District[];
  towns: Town[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [step, setStep] = useState<"details" | "code">("details");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [townId, setTownId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(configured ? null : t.errors.notConfigured);

  const signup = mode === "signup";
  const address = email.trim().toLowerCase();

  /** Log-ins go back where they came from; a new account first says whether it is a dealer. */
  function finish(isNew = false) {
    const next = new URLSearchParams(window.location.search).get("next");
    // ?next=/ur/post or /en/search?make=toyota: same-site paths only.
    const back = next && /^\/(en|ur)(\/[\w\-/]*)?(\?[\w=&%.\-]*)?$/.test(next) ? next : `/${locale}`;
    router.replace(isNew ? `/${locale}/welcome` : back);
    router.refresh();
  }

  function fail(message: string) {
    setBusy(false);
    setError(message);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const phone = signup ? normalizePkMobile(whatsapp) : null;
    if (signup && name.trim().length < 2) return fail(t.errors.nameRequired);
    if (signup && !phone) return fail(t.errors.whatsappInvalid);
    if (signup && !townId) return fail(t.errors.townRequired);
    if (!EMAIL.test(address)) return fail(t.errors.invalidEmail);
    if (password.length < MIN_PASSWORD) return fail(t.errors.weakPassword);
    if (signup && password !== confirm) return fail(t.errors.passwordMismatch);
    const supabase = getSupabaseBrowser();
    if (!supabase) return fail(t.errors.notConfigured);

    setBusy(true);
    setError(null);
    setNotice(null);

    if (!signup) {
      const { error: err } = await supabase.auth.signInWithPassword({ email: address, password });
      if (!err) return finish();
      if (err.code !== "email_not_confirmed") return fail(t.errors[errorKey(err)]);
      // Signed up earlier but never entered the code: send a fresh one.
      await supabase.auth.resend({ type: "signup", email: address });
      setBusy(false);
      return setStep("code");
    }

    const { data, error: err } = await supabase.auth.signUp({
      email: address,
      password,
      options: { data: { full_name: name.trim(), whatsapp: phone, town_id: townId } },
    });
    if (err) return fail(t.errors[errorKey(err)]);
    if (data.session) return finish(true); // confirmation is switched off on the server
    // For an address that already has an account, Supabase sends nothing and returns no identities.
    if (data.user && data.user.identities?.length === 0) return fail(t.errors.emailTaken);
    setBusy(false);
    setStep("code");
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!CODE.test(code)) return fail(t.errors.badCode);
    const supabase = getSupabaseBrowser();
    if (!supabase) return fail(t.errors.notConfigured);
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.auth.verifyOtp({ email: address, token: code, type: "email" });
    if (err) return fail(err.status === 429 ? t.errors.rateLimited : t.errors.badCode);
    finish(true);
  }

  async function resend() {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: err } = await supabase.auth.resend({ type: "signup", email: address });
    setBusy(false);
    if (err) return setError(t.errors[errorKey(err)]);
    setNotice(t.resent);
  }

  const messages = (
    <>
      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </>
  );

  if (step === "code") {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">{t.codeTitle}</h2>
        <p className="text-stone-600">{fill(t.codeSentTo, { email: "⁦" + address + "⁩" })}</p>
        <form onSubmit={verify} className="space-y-4" noValidate>
          <label className="block space-y-1">
            <span className="font-medium">{t.codeLabel}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              dir="ltr"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${input} text-center tracking-[0.4em]`}
            />
          </label>
          <button type="submit" disabled={busy} className={primary}>{busy ? t.working : t.verify}</button>
        </form>
        <div className="flex justify-between text-sm">
          <button
            type="button"
            className="text-brand underline"
            onClick={() => {
              setStep("details");
              setCode("");
              setError(null);
              setNotice(null);
            }}
          >
            {t.changeDetails}
          </button>
          <button type="button" className="text-brand underline" disabled={busy} onClick={resend}>{t.resend}</button>
        </div>
        {messages}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {signup && (
          <>
            <label className="block space-y-1">
              <span className="font-medium">{t.nameLabel}</span>
              <input type="text" autoComplete="name" maxLength={80} dir="auto" value={name} onChange={(e) => setName(e.target.value)} className={input} />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">{t.whatsappLabel}</span>
              <input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={input} />
              <span className="block text-sm text-stone-500">{t.whatsappHint}</span>
            </label>
            <label className="block space-y-1">
              <span className="font-medium">{t.townLabel}</span>
              <select value={townId} onChange={(e) => setTownId(e.target.value)} className={input}>
                <option value="">{t.townSelect}</option>
                {districts.map((d) => (
                  <optgroup key={d.id} label={localName(d, locale)}>
                    {towns.filter((tw) => tw.district_id === d.id).map((tw) => (
                      <option key={tw.id} value={tw.id}>{localName(tw, locale)}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </>
        )}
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
          <PasswordInput value={password} onChange={setPassword} className={input} autoComplete={signup ? "new-password" : "current-password"} showLabel={t.showPassword} hideLabel={t.hidePassword} />
          {signup && <span className="block text-sm text-stone-500">{t.passwordHint}</span>}
        </label>
        {signup && (
          <label className="block space-y-1">
            <span className="font-medium">{t.confirmLabel}</span>
            <PasswordInput value={confirm} onChange={setConfirm} className={input} autoComplete="new-password" showLabel={t.showPassword} hideLabel={t.hidePassword} />
          </label>
        )}
        {!signup && (
          <a href={`/${locale}/forgot-password`} className="block text-end text-sm text-brand underline">
            {t.forgot}
          </a>
        )}
        <button type="submit" disabled={busy || !configured} className={primary}>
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

      {messages}
    </div>
  );
}
