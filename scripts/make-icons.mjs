// Draws the app icon (a simple car in a teal square) and writes PNGs to public/icons.
// Run once: node scripts/make-icons.mjs  (uses sharp, which ships with Next.js)
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const car = `
  <path d="M96 300 L130 214 Q140 190 170 190 L342 190 Q372 190 382 214 L416 300 Q432 304 432 324 L432 352 L80 352 L80 324 Q80 304 96 300 Z" fill="#fff"/>
  <path d="M152 218 L184 218 L184 268 L136 268 Z M204 218 L308 218 L308 268 L204 268 Z M328 218 L360 218 L376 268 L328 268 Z" fill="#0f766e"/>
  <circle cx="168" cy="356" r="38" fill="#0f766e" stroke="#fff" stroke-width="14"/>
  <circle cx="344" cy="356" r="38" fill="#0f766e" stroke="#fff" stroke-width="14"/>`;

const svg = (radius, scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#0f766e"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${car}</g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const out = async (name, size, radius, scale) =>
  sharp(Buffer.from(svg(radius, scale))).resize(size, size).png({ compressionLevel: 9 }).toFile(`public/icons/${name}`);

await out("icon-192.png", 192, 96, 1);
await out("icon-512.png", 512, 96, 1);
// Maskable: full-bleed background, artwork kept inside the central safe zone.
await out("maskable-512.png", 512, 0, 0.72);
await out("apple-touch-icon.png", 180, 0, 0.86);
console.log("icons written");
