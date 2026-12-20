"use client";

import { useEffect } from "react";

/**
 * Keyboard shortcuts for the review queue: J / K next and previous ad, A approve, R jump to the reason
 * (then Enter on the reason, or on the note, rejects). Ignored while typing in a field.
 */
export function ReviewKeys() {
  useEffect(() => {
    let current = -1;
    const items = () => Array.from(document.querySelectorAll<HTMLElement>("[data-review]"));
    const focusAt = (i: number) => {
      const list = items();
      if (list.length === 0) return;
      current = Math.max(0, Math.min(list.length - 1, i));
      list[current].focus({ preventScroll: true });
      list[current].scrollIntoView({ block: "start", behavior: "smooth" });
    };
    const active = () => {
      const list = items();
      const i = list.findIndex((el) => el.contains(document.activeElement));
      return i >= 0 ? list[i] : current >= 0 ? list[current] : null;
    };

    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if (typing) {
        if (e.key === "Enter" && el.matches("select[data-reject-reason]")) {
          e.preventDefault();
          (el as HTMLSelectElement).form?.requestSubmit();
        }
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "j" || key === "k") {
        const list = items();
        const at = active();
        const i = at ? list.indexOf(at) : -1;
        focusAt(key === "j" ? i + 1 : Math.max(0, i - 1));
        e.preventDefault();
      } else if (key === "a") {
        active()?.querySelector<HTMLButtonElement>("[data-approve]")?.click();
      } else if (key === "r") {
        const select = active()?.querySelector<HTMLSelectElement>("select[data-reject-reason]");
        if (select) {
          select.focus();
          e.preventDefault();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
