// @vitest-environment node
import { expect, it } from "vitest";
import { logoOf, MAX_LOGO_BYTES } from "./image";
import { bitmap, ico, png } from "./test-images";

it("nimmt PNG und ICO, auch ein ICO mit PNG darin", () => {
  expect(logoOf(png(180))?.type).toBe("image/png");
  expect(logoOf(ico(bitmap(16), bitmap(32)))?.type).toBe("image/x-icon");
  expect(logoOf(ico(png(256)))?.type).toBe("image/x-icon");
});

it("nimmt nichts, was nur so tut, und nichts Übergroßes", () => {
  const text = (value: string) => new TextEncoder().encode(value);
  expect(logoOf(text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).toBeNull();
  expect(logoOf(text("<html>Nicht gefunden</html>"))).toBeNull();
  expect(logoOf(new Uint8Array())).toBeNull();
  // Wenige Bytes, entpackt aber Gigabytes.
  expect(logoOf(png(30_000))).toBeNull();
  expect(logoOf(ico(bitmap(32), png(30_000)))).toBeNull();
  expect(logoOf(ico(bitmap(30_000)))).toBeNull();
  expect(logoOf(png(180, 180, MAX_LOGO_BYTES + 1))).toBeNull();
  // Ein Eintrag, dessen Bild außerhalb der Datei läge.
  expect(logoOf(ico(bitmap(32)).subarray(0, 30))).toBeNull();
});

it("liest die Maße nur aus einem echten Kopf: IHDR muss der erste Chunk sein (PNG §5.6)", () => {
  // Apples „CgBI“ vor dem IHDR: Was hier wie 16 px aussieht, ist dessen Inhalt; das Bild hat 30.000 px.
  const crafted = new Uint8Array(120);
  const view = new DataView(crafted.buffer);
  crafted.set(png(1).subarray(0, 8));
  view.setUint32(8, 4);
  crafted.set(new TextEncoder().encode("CgBI"), 12);
  view.setUint32(16, 16);
  view.setUint32(20, 16);
  crafted.set(png(30_000).subarray(8, 33), 24);
  expect(logoOf(crafted)).toBeNull();
  expect(logoOf(ico(crafted))).toBeNull();
});
