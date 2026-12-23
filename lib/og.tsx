import "server-only";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { photoUrl } from "@/lib/format";

export const OG_SIZE = { width: 1200, height: 630 };

/** The image renderer draws only Latin text properly, so anything else is left out. */
const latin = (s: string) => s.replace(/[^\x20-\x7E·]/g, "").replace(/\s+/g, " ").trim();

/** Photos are stored as WebP, which the image renderer cannot read, so they are turned into JPEG first. */
async function photoData(path: string): Promise<string | null> {
  try {
    const res = await fetch(photoUrl(path));
    if (!res.ok) return null;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(OG_SIZE.width, OG_SIZE.height, { fit: "cover" })
      .jpeg({ quality: 70 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

/** What a link shows when shared: the photo with title, price and town across the bottom. */
export async function shareImage({ photo, title, price, place }: { photo?: string; title: string; price: string; place: string }) {
  const src = photo ? await photoData(photo) : null;
  const png = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", width: "100%", height: "100%", background: "#0f766e", position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn into the share image */}
        {src && <img src={src} alt="" width={OG_SIZE.width} height={OG_SIZE.height} style={{ position: "absolute", top: 0, left: 0 }} />}
        <div style={{ display: "flex", flexDirection: "column", padding: "32px 48px", background: "rgba(0,0,0,0.72)", color: "white" }}>
          <div style={{ display: "flex", fontSize: 48 }}>{latin(title)}</div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: 72, color: "#fbbf24" }}>{latin(price)}</div>
            <div style={{ display: "flex", fontSize: 34 }}>{latin(place)}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, opacity: 0.85 }}>GilgitWheels</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
  // A photo as PNG is over 1 MB, which WhatsApp will not preview; JPEG is about a tenth of that.
  const jpeg = await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 75 }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" },
  });
}
