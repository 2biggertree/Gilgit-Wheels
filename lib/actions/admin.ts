"use server";

import { MAX_ACCOUNTS } from "@/lib/plans";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { TAGS } from "@/lib/data";
import { normalizePkMobile } from "@/lib/phone";
import { z } from "zod";

// Staff-only actions. Every one re-checks the role (is_moderator or is_admin) on the server, and the
// database enforces it again through RLS and writes the admin_log rows.

const BACK = /^\/(en|ur)\/admin(\/[a-z]+)?(\?[\w=&%.-]*)?$/;

/** Moderators and admins: ads, reports, bans, flagged chassis numbers. */
async function staffClient() {
  const supabase = await createSupabaseServer();
  if (!supabase) redirect("/");
  const { data } = await supabase.rpc("is_moderator");
  if (data !== true) redirect("/");
  return supabase;
}

async function adminClient() {
  const supabase = await createSupabaseServer();
  if (!supabase) redirect("/");
  const { data } = await supabase.rpc("is_admin");
  if (data !== true) redirect("/");
  return supabase;
}

/** Back to the admin page the form came from, with an optional error shown on it. */
function back(form: FormData, error?: string): never {
  const to = String(form.get("returnTo") ?? "");
  const base = BACK.test(to) ? to.split("?")[0] : "/en/admin";
  redirect(error ? `${base}?error=${encodeURIComponent(error)}` : base);
}

const uuid = z.string().uuid();

const reviewFields = z.object({
  variant: z.string().max(60),
  colour: z.string().max(40),
  description: z.string().max(4000),
  mileage_km: z.string().regex(/^\d{0,7}$/),
  engine_cc: z.string().regex(/^\d{0,5}$/),
});

/** Approve a waiting ad, with any corrections made on the review card (changes are audit-logged by the database). */
export async function approveListing(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  const edits = reviewFields.safeParse(Object.fromEntries(["variant", "colour", "description", "mileage_km", "engine_cc"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!id.success || !edits.success) back(form, "Check the corrected fields (numbers only for kilometres and engine size).");
  const { error } = await supabase.rpc("approve_listing", { p_id: id.data, p_edits: edits.data });
  if (error) back(form, error.message.includes("ORDER_STATE") ? "That ad was already handled." : error.message);
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(id.data));
  back(form);
}

/** Refuse a waiting ad with a reason; the seller is told and can fix and resubmit. */
export async function rejectListing(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  const code = z.enum(["photos", "details", "price", "paperwork", "duplicate", "not_allowed", "other"]).safeParse(form.get("reason"));
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  if (!id.success || !code.success) back(form, "Pick a reason.");
  if (code.data === "other" && note.length < 3) back(form, "Explain the reason for the seller.");
  const { error } = await supabase.rpc("reject_listing", { p_id: id.data, p_code: code.data, p_note: note });
  if (error) back(form, error.message.includes("ORDER_STATE") ? "That ad was already handled." : error.message);
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(id.data));
  back(form);
}

/** Admin only: make someone a moderator, or take it away again (a dealer goes back to dealer). */
export async function setModerator(form: FormData) {
  const supabase = await adminClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const make = form.get("moderator") === "true";
  let role: "moderator" | "user" | "dealer" = "moderator";
  if (!make) {
    const { data: dealer } = await supabase.from("dealers").select("id").eq("owner_id", id.data).maybeSingle();
    role = dealer ? "dealer" : "user";
  }
  const { error } = await supabase.from("profiles").update({ role }).eq("id", id.data);
  if (error) back(form, error.message);
  back(form);
}

export async function setListingStatus(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  const status = z.enum(["live", "hidden", "sold", "deleted"]).safeParse(form.get("status"));
  if (!id.success || !status.success) back(form, "Invalid request.");
  const { error } = await supabase.from("listings").update({ status: status.data }).eq("id", id.data);
  if (error) back(form, error.message);
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(id.data));
  back(form);
}

export async function resolveReport(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  const status = z.enum(["actioned", "dismissed"]).safeParse(form.get("status"));
  const hideListing = uuid.safeParse(form.get("hideListing"));
  if (!id.success || !status.success) back(form, "Invalid request.");
  if (hideListing.success) {
    const { error } = await supabase.from("listings").update({ status: "hidden" }).eq("id", hideListing.data);
    if (error) back(form, error.message);
    updateTag(TAGS.listings);
    updateTag(TAGS.listing(hideListing.data));
  }
  const { error } = await supabase.from("reports").update({ status: status.data }).eq("id", id.data);
  if (error) back(form, error.message);
  back(form);
}

export async function setBanned(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const banned = form.get("banned") === "true";
  const { error } = await supabase.from("profiles").update({ banned }).eq("id", id.data);
  if (error) back(form, error.message);
  updateTag(TAGS.listings); // banned sellers' ads leave the public view
  back(form);
}

const dealerForm = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/),
  town_id: z.coerce.number().int().positive(),
  whatsapp: z.string().trim().min(10).max(20),
});

export async function createDealer(form: FormData) {
  const supabase = await adminClient();
  const parsed = dealerForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(form, "Check the dealer details (slug: letters, numbers, dashes; at least 3 characters).");
  const whatsapp = normalizePkMobile(parsed.data.whatsapp);
  if (!whatsapp) back(form, "Enter a valid Pakistani mobile number.");
  const { data: owner } = await supabase.from("profiles").select("id").ilike("email", parsed.data.email).maybeSingle();
  if (!owner) back(form, "No account with that email. The dealer must sign up first.");
  const { error } = await supabase.from("dealers").insert({
    owner_id: owner.id,
    name: parsed.data.name,
    slug: parsed.data.slug,
    town_id: parsed.data.town_id,
    whatsapp,
  });
  if (error) back(form, error.code === "23505" ? "That slug or account already has a dealer profile." : error.message);
  updateTag(TAGS.listings);
  back(form);
}

export async function setDealerVerified(form: FormData) {
  const supabase = await adminClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const verified = form.get("verified") === "true";
  const { error } = await supabase.from("dealers").update({ verified }).eq("id", id.data);
  if (error) back(form, error.message);
  updateTag(TAGS.listings);
  back(form);
}

export async function flagChassis(form: FormData) {
  const supabase = await staffClient();
  const raw = String(form.get("chassis") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length < 5) back(form, "Enter the full chassis number.");
  const note = String(form.get("note") ?? "").trim().slice(0, 300) || null;
  const { error } = await supabase.from("flagged_chassis").upsert({ chassis_no: raw, note });
  if (error) back(form, error.message);
  back(form);
}

export async function unflagChassis(form: FormData) {
  const supabase = await staffClient();
  const chassis = String(form.get("chassis") ?? "");
  const { error } = await supabase.from("flagged_chassis").delete().eq("chassis_no", chassis);
  if (error) back(form, error.message);
  back(form);
}

// Payments and settings. The money rules live in the database functions; these only call them.

async function callOrder(form: FormData, fn: "confirm_order" | "reject_order" | "refund_order", args: Record<string, string>) {
  const supabase = await adminClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const { error } = await supabase.rpc(fn, { p_order: id.data, ...args });
  if (error) back(form, error.message.includes("ORDER_STATE") ? "That order was already handled." : error.message);
  updateTag(TAGS.listings); // plans and promotions change what is shown and in which order
  back(form);
}

export async function confirmOrder(form: FormData) {
  await callOrder(form, "confirm_order", {});
}

export async function rejectOrder(form: FormData) {
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  if (reason.length < 3) back(form, "Write a short reason so the buyer knows what to fix.");
  await callOrder(form, "reject_order", { p_reason: reason });
}

export async function refundOrder(form: FormData) {
  await callOrder(form, "refund_order", { p_note: String(form.get("note") ?? "").trim().slice(0, 300) });
}

const productForm = z.object({
  code: z.string().regex(/^[a-z_]{3,40}$/),
  price_pkr: z.coerce.number().int().min(0).max(1_000_000),
  duration_days: z.coerce.number().int().min(1).max(365),
  listing_limit: z.coerce.number().int().min(1).max(1000),
});

export async function markServiceDone(form: FormData) {
  const supabase = await adminClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const url = String(form.get("url") ?? "").trim();
  if (!/^https:\/\/(www\.)?instagram\.com\/\S+$/.test(url) || url.length > 300) back(form, "Paste the link of the Instagram post (it starts with https://www.instagram.com/).");
  const { error } = await supabase.rpc("mark_service_done", { p_id: id.data, p_url: url });
  if (error) back(form, error.message.includes("ORDER_STATE") ? "That one was already handled." : error.message);
  back(form);
}

export async function saveProduct(form: FormData) {
  const supabase = await adminClient();
  const parsed = productForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) back(form, "Check the price, days and ad limit.");
  const { code, ...values } = parsed.data;
  const { error } = await supabase.from("products").update(values).eq("code", code);
  if (error) back(form, error.message);
  back(form);
}

const clean = (form: FormData, key: string) => String(form.get(key) ?? "").trim().slice(0, 100);

export async function saveSettings(form: FormData) {
  const supabase = await adminClient();
  const free = z.coerce.number().int().min(1).max(100).safeParse(form.get("free_ad_limit"));
  const hours = z.coerce.number().int().min(1).max(720).safeParse(form.get("order_expiry_hours"));
  if (!free.success || !hours.success) back(form, "Check the free ad limit and the order deadline.");
  const accounts: { name: string; title: string; number: string }[] = [];
  for (let i = 0; i < MAX_ACCOUNTS; i++) {
    const name = clean(form, `acc_name_${i}`);
    const number = clean(form, `acc_number_${i}`);
    if (!name && !number) continue;
    if (!name || !number) back(form, "Each account needs both a name (for example NayaPay) and a number.");
    if (name.length > 40 || number.length > 60) back(form, "An account name or number is too long.");
    if (accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) back(form, `Two accounts are called ${name}. Give them different names.`);
    accounts.push({ name, title: clean(form, `acc_title_${i}`), number });
  }
  // Fee bands: four rows, prices ascending, the last one has no limit.
  const tiers: { below?: number; fee: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const fee = z.coerce.number().int().min(0).max(1_000_000).safeParse(form.get(`tier_fee_${i}`));
    if (!fee.success) back(form, "Check the ad fees: whole rupees, 0 or more.");
    if (i === 3) { tiers.push({ fee: fee.data }); break; }
    const below = z.coerce.number().positive().max(100000).safeParse(form.get(`tier_below_${i}`));
    if (!below.success) back(form, "Check the prices in the fee bands (in lac).");
    const pkr = Math.round(below.data * 100000);
    if (i > 0 && pkr <= (tiers[i - 1].below ?? 0)) back(form, "Fee band prices must go up from the first to the last.");
    tiers.push({ below: pkr, fee: fee.data });
  }
  const { error } = await supabase.from("settings").upsert([
    { key: "free_ad_limit", value: free.data },
    { key: "order_expiry_hours", value: hours.data },
    { key: "payment_accounts", value: accounts },
    { key: "ad_fee_tiers", value: tiers },
  ]);
  if (error) back(form, error.message);
  updateTag(TAGS.listings); // the free limit decides which ads are shown
  back(form);
}

export async function assignCheck(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  const partner = clean(form, "partner").slice(0, 80);
  const dateRaw = String(form.get("date") ?? "").trim();
  if (!id.success || !partner) back(form, "Give the partner's name (or yours, for a paperwork check).");
  if (dateRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) back(form, "Check the date.");
  const { error } = await supabase.rpc("assign_check", { p_id: id.data, p_partner: partner, p_date: dateRaw || null });
  if (error) back(form, error.message.includes("ORDER_STATE") ? "That request is not waiting for a partner." : error.message);
  back(form);
}

/** Close a request with the result text and the files already uploaded to check-results/<id>/. Called from the browser form. */
export async function closeCheck(input: { id: string; text: string; files: string[] }): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await staffClient();
  const parsed = z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(4000), files: z.array(z.string().max(200)).max(10) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Write the result (up to 4000 characters)." };
  const { error } = await supabase.rpc("close_check", { p_id: parsed.data.id, p_text: parsed.data.text, p_files: parsed.data.files });
  if (error) return { ok: false, error: error.message.includes("ORDER_STATE") ? "That request is already closed." : error.message };
  return { ok: true };
}

// Rentals: partners are decided by admins, vehicles by any staff member. The rules live in the database.

export async function decideRentalPartner(form: FormData) {
  const supabase = await adminClient();
  const id = uuid.safeParse(form.get("id"));
  const status = z.enum(["approved", "rejected", "suspended", "pending"]).safeParse(form.get("status"));
  const commission = Number(form.get("commission"));
  if (!id.success || !status.success || !(commission >= 0 && commission <= 50)) back(form, "Check the commission (0 to 50).");
  const { error } = await supabase.rpc("decide_rental_partner", {
    p_id: id.data, p_status: status.data, p_commission: commission, p_cnic: form.get("cnic") === "on",
    p_note: String(form.get("note") ?? "").trim().slice(0, 300) || null,
  });
  if (error) back(form, error.message);
  updateTag(TAGS.listings);
  back(form);
}

export async function reviewRentalVehicle(form: FormData) {
  const supabase = await staffClient();
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) back(form, "Invalid request.");
  const approve = form.get("decision") === "approve";
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  if (!approve && note.length < 3) back(form, "Write a short reason so the owner knows what to fix.");
  const { error } = await supabase.rpc("review_rental", { p_id: id.data, p_approve: approve, p_note: note || null });
  if (error) back(form, error.message);
  back(form);
}
