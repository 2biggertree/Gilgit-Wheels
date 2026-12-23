import { getReferenceData } from "@/lib/data";
import { getRental } from "@/lib/rentals-data";
import { rentalTitle } from "@/lib/rentals";
import { OG_SIZE, shareImage } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "Photo, daily price and pickup town of this rental vehicle";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, ref] = await Promise.all([getRental(id), getReferenceData()]);
  if (!data) return new Response("Not found", { status: 404 });
  const r = data.rental;
  return shareImage({
    photo: data.photos[0]?.path,
    title: `${rentalTitle(r)} for rent`,
    price: `Rs ${r.price_per_day.toLocaleString("en-IN")} / day`,
    place: ref.towns.filter((t) => r.pickup_towns.includes(t.id)).map((t) => t.name_en).slice(0, 2).join(", "),
  });
}
