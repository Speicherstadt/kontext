import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { APP_COLORS, iconsOf } from "./app-identity";

/** Breite und Höhe aus dem Kopf eines PNG (RFC 2083, 4.1.1 IHDR). */
const sizeOf = (file: string) => {
  const png = readFileSync(file);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

it.each(APP_COLORS)("hat das Symbol in jeder Größe: %s", (color) => {
  const folder = `public${iconsOf(color)}`;
  expect(readFileSync(`${folder}/favicon.svg`, "utf8")).toContain("<svg");
  expect(sizeOf(`${folder}/icon-192.png`)).toEqual([192, 192]);
  expect(sizeOf(`${folder}/icon-512.png`)).toEqual([512, 512]);
  expect(sizeOf(`${folder}/icon-maskable-512.png`)).toEqual([512, 512]);
  expect(sizeOf(`${folder}/apple-touch-icon.png`)).toEqual([180, 180]);
});
