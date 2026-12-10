/**
 * Normalise a Pakistani mobile number to E.164 (+923XXXXXXXXX).
 * Accepts 03001234567, 3001234567, 923001234567, +92 300 1234567, 0092...
 * Returns null if it is not a valid Pakistani mobile number.
 */
export function normalizePkMobile(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = digits.slice(4);
  else if (digits.startsWith("92")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^3\d{9}$/.test(digits) ? `+92${digits}` : null;
}

/** +923001234567 -> 0300 1234567 (how people write numbers locally). */
export function formatPkMobile(e164: string): string {
  const d = e164.replace(/^\+92/, "");
  return `0${d.slice(0, 3)} ${d.slice(3)}`;
}
