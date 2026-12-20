import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { getReferenceData } from "@/lib/data";
import { listingFields } from "@/lib/validation";
import { PhotoEditor } from "@/components/PhotoEditor";
import { PostWizard } from "@/components/PostWizard";
import { LoginPrompt } from "@/components/LoginPrompt";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.post.editTitle, robots: { index: false } };
}

export default async function EditPage({ params }: PageProps<"/[locale]/my-ads/[id]/edit">) {
  const t = await getDictionary();
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">{t.post.editTitle}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
        <EditGate params={params} />
      </Suspense>
    </div>
  );
}

async function EditGate({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user, locale, t] = await Promise.all([params, getSessionUser(), getLocale(), getDictionary()]);
  if (!user) {
    return <LoginPrompt locale={locale} next={`/${locale}/my-ads/${id}/edit`} text={t.post.loginFirst} button={t.nav.login} />;
  }

  const supabase = await createSupabaseServer();
  const { data } = await supabase!
    .from("listings")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id)
    .in("status", ["pending", "live", "rejected"])
    .maybeSingle();
  if (!data) notFound();

  const initial = listingFields.safeParse(data);
  if (!initial.success) notFound();

  const [reference, photos] = await Promise.all([
    getReferenceData(),
    supabase!.from("listing_photos").select("position, path, thumb_path, width, height, phash").eq("listing_id", id).order("position"),
  ]);
  return (
    <div className="space-y-6">
    <PhotoEditor listingId={id} userId={user.id} initial={photos.data ?? []} t={t.post} errorsT={t.errors} />
    <PostWizard
      locale={locale}
      userId={user.id}
      reference={reference}
      t={t.post}
      errorsT={t.errors}
      edit={{ id, initial: initial.data, requeueNote: t.myAds.editRequeues }}
    />
    </div>
  );
}
