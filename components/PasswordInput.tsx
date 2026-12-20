"use client";

import { useState } from "react";

/** A password field with an eye button that shows or hides what was typed (typing blind on a phone is how typos happen). */
export function PasswordInput({
  value, onChange, className, autoComplete, showLabel, hideLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  autoComplete: "current-password" | "new-password";
  showLabel: string;
  hideLabel: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        dir="ltr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} pe-12`}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? hideLabel : showLabel}
        aria-pressed={shown}
        className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-stone-500 hover:text-stone-800"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}
