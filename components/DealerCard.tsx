import Link from "next/link";

/** One dealership in the directory and the home-page strip. */
export function DealerCard({
  href, name, town, verified, promoted, verifiedLabel, promotedLabel,
}: { href: string; name: string; town?: string; verified: boolean; promoted: boolean; verifiedLabel: string; promotedLabel: string }) {
  return (
    <Link
      href={href}
      className={`block space-y-1 rounded-lg border bg-white p-4 ${promoted ? "border-amber-400" : "border-stone-200"}`}
    >
      <span className="block font-semibold" dir="auto">{name}</span>
      <span className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
        {promoted && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">★ {promotedLabel}</span>}
        {verified && <span className="rounded bg-brand-soft px-1.5 py-0.5 text-xs font-semibold text-brand-dark">✓ {verifiedLabel}</span>}
        {town && <span>{town}</span>}
      </span>
    </Link>
  );
}
