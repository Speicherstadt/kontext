/**
 * The app icon, a folded paper plane ("Senden") on a shaded tile, drawn once here and written to `public/` in every
 * size the browsers ask for and every color an instance can choose (src/lib/app-identity.ts): `bun run icons`.
 * Rendered by Chromium from Playwright, so the PNGs match the SVG exactly.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { APP_COLORS, type AppColor, iconsOf } from "../src/lib/app-identity";

const out = (name: string) => new URL(`../public/${name}`, import.meta.url).pathname;

/**
 * The tile from its lit to its shaded corner, and the plane's three faces from light to shade: the same steps of
 * Tailwind's palette in every color (600, 950, then 50, 200 and 400), so each keeps the depth of the grey one.
 */
type Shades = { tile: [string, string]; faces: [string, string, string] };

const SHADES: Record<AppColor, Shades> = {
  gray: { tile: ["#3f3f46", "#09090b"], faces: ["#fafafa", "#d4d4d8", "#71717a"] },
  red: { tile: ["#dc2626", "#450a0a"], faces: ["#fef2f2", "#fecaca", "#f87171"] },
  orange: { tile: ["#ea580c", "#431407"], faces: ["#fff7ed", "#fed7aa", "#fb923c"] },
  yellow: { tile: ["#ca8a04", "#422006"], faces: ["#fefce8", "#fef08a", "#facc15"] },
  green: { tile: ["#16a34a", "#052e16"], faces: ["#f0fdf4", "#bbf7d0", "#4ade80"] },
  teal: { tile: ["#0891b2", "#083344"], faces: ["#ecfeff", "#a5f3fc", "#22d3ee"] },
  blue: { tile: ["#2563eb", "#172554"], faces: ["#eff6ff", "#bfdbfe", "#60a5fa"] },
  violet: { tile: ["#9333ea", "#3b0764"], faces: ["#faf5ff", "#e9d5ff", "#c084fc"] },
  pink: { tile: ["#db2777", "#500724"], faces: ["#fdf2f8", "#fbcfe8", "#f472b6"] },
};

/** The plane in a 512 box, scaled about the centre (maskable icons keep it in the safe circle). */
const plane = (scale: number, faces: Shades["faces"]) =>
  `<g transform="translate(256 256) scale(${scale}) translate(-252 -260)" stroke-linejoin="round">
    <path d="M404 112 100 244l122 46z" fill="${faces[0]}"/>
    <path d="M404 112 222 290l50 118z" fill="${faces[1]}"/>
    <path d="M222 290l50 118-6-96z" fill="${faces[2]}"/></g>`;

/** Rounded for the browser tab and the "any" icons; square where the system cuts its own shape. */
const appIcon = ({ tile, faces }: Shades, { radius, scale }: { radius: number; scale: number }) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Kontext</title><defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tile[0]}"/><stop offset="1" stop-color="${tile[1]}"/></linearGradient>
<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000" flood-opacity=".5"/></filter>
<clipPath id="tile"><rect width="512" height="512" rx="${radius}"/></clipPath></defs>
<g clip-path="url(#tile)"><rect width="512" height="512" fill="url(#bg)"/><rect width="512" height="512" fill="url(#gloss)"/>
<g filter="url(#shadow)">${plane(scale, faces)}</g></g></svg>`;

// Android draws the notification badge from its alpha channel alone: a white plane on transparency.
// One outline, not the three faces: their shared edges would show as seams.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<path transform="translate(256 256) scale(1.45) translate(-252 -260)" d="M404 112 100 244l122 46 50 118z" fill="#fff"/></svg>`;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const page = await browser.newPage();

const writePng = async (name: string, svg: string, size: number) => {
  await page.setViewportSize({ width: size, height: size });
  const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  await page.setContent(`<body style="margin:0">${sized}</body>`);
  await page.screenshot({ path: out(name), omitBackground: true });
};

/** One color in every size, under the address the app asks for it. */
const writeColor = async (color: AppColor) => {
  const shades = SHADES[color];
  const rounded = appIcon(shades, { radius: 112, scale: 1 });
  const square = appIcon(shades, { radius: 0, scale: 1 });
  // Android shows the middle 72 of 108 dp (a circle of radius 171 here) and some launchers add a
  // ring inside that; the tip, 212 from the centre at scale 1, keeps a fifth of the radius clear.
  const maskable = appIcon(shades, { radius: 0, scale: 0.64 });
  const folder = iconsOf(color).slice(1);
  const at = (name: string) => (folder ? `${folder}/${name}` : name);
  await mkdir(out(folder), { recursive: true });
  await writeFile(out(at("favicon.svg")), rounded);
  await writePng(at("icon-192.png"), rounded, 192);
  await writePng(at("icon-512.png"), rounded, 512);
  await writePng(at("icon-maskable-512.png"), maskable, 512);
  await writePng(at("apple-touch-icon.png"), square, 180);
};

for (const color of APP_COLORS) await writeColor(color);
await writePng("badge-96.png", badge, 96);
await browser.close();
