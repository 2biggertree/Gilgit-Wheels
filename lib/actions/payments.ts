"use server";

import { z } from "zod";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { PAYMENT_METHODS } from "@/lib/plans";

export type PayErrorCode =
  | "NOT_SIGNED_IN" | "NO_DEALER" | "BANNED" | "TOO_MANY_ORDERS" | "INVALID"
  | "ORDER_EXPIRED" | "ORDER_STATE" | "NOT_FOUND" | "GENERIC";

export type PayResult<T = object> = ({ ok: true } & T) | { ok: false; code: PayErrorCode };

const CODES: PayErrorCode[] = ["NO_DEALER", "BANNED", "TOO_MANY_ORDERS", "INVALID", "ORDER_EXPIRED", "ORDER_STATE", "NOT_FOUND"];
const toCode = (message?: string): PayErrorCode => CODES.find((c) => message?.includes(c)) ?? "GENERIC";

/** Start (or reopen) an order for a plan, or a promotion of one of your ads. The price is set by the database, never by the browser. */
export async function createOrder(productCode: string, listingId?: string): Promise<PayResult<{ id: string }>> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "NOT_SIGNED_IN" };
  if (!/^[a-z_]{3,40}$/.test(productCode)) return { ok: false, code: "INVALID" };
  if (listingId !== undefined && !z.string().uuid().safeParse(listingId).success) return { ok: false, code: "INVALID" };
  const { data, error } = await supabase.rpc("create_order", { p_product: productCode, ...(listingId ? { p_listing: listingId } : {}) });
  if (error || typeof data !== "string") return { ok: false, code: toCode(error?.message) };
  return { ok: true, id: data };
}

const payment = z.object({
  orderId: z.string().uuid(),
  method: z.enum(PAYMENT_METHODS),
  txnId: z.string().trim().min(4).max(40),
  proofPath: z.string().max(200).nullable(),
});

/** "I have paid": records the transaction id and the screenshot (already uploaded) for an admin to check. */
export async function submitPayment(input: z.input<typeof payment>): Promise<PayResult> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "NOT_SIGNED_IN" };
  const parsed = payment.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID" };
  const { orderId, method, txnId, proofPath } = parsed.data;
  const { error } = await supabase.rpc("submit_payment", {
    p_order: orderId, p_method: method, p_txn: txnId, p_proof: proofPath,
  });
  return error ? { ok: false, code: toCode(error.message) } : { ok: true };
}
