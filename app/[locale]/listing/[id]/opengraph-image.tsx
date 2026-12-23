import { getPublicListing } from "@/lib/data";
import { carTitle, formatPrice } from "@/lib/format";
import { OG_SIZE, shareImage } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "Photo, price and town of this vehicle";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getPublicListing(id);
  if (!data) return new Response("Not found", { status: 404 });
  const l = data.listing;
  return shareImage({
    photo: data.photos[0]?.path,
    title: carTitle(l),
    price: `${l.status === "sold" ? "SOLD · " : ""}${formatPrice(l.price_pkr, "en")}`,
    place: l.town_en === l.district_en ? l.town_en : `${l.town_en}, ${l.district_en}`,
  });
}
