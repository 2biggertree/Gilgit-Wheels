"use client";

import { logLead } from "@/lib/actions/leads";

/** A WhatsApp or Call link that also counts the tap for the seller's lead numbers. */
export function LeadLink({
  listingId, kind, href, className, children,
}: { listingId: string; kind: "whatsapp" | "call"; href: string; className: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      {...(kind === "whatsapp" ? { target: "_blank", rel: "noopener" } : {})}
      className={className}
      onClick={() => { void logLead({ listingId, kind }); }}
    >
      {children}
    </a>
  );
}
