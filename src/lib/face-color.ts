/**
 * Die Farbe eines Avatars ohne Foto, aus dem Namen: derselbe Name bekommt überall dieselbe. Sie
 * hilft beim Unterscheiden und sagt nichts über die Echtheit: Ein gefälschter Absender mit dem
 * Namen einer Kollegin bekommt auch ihre Farbe (davor warnt die Prüfung des Absenders).
 */

/** Ganze Klassennamen, damit Tailwind sie findet; die Werte stehen in src/styles.css. */
export const FACE_COLORS = [
  "bg-face-sky text-face-sky-ink",
  "bg-face-teal text-face-teal-ink",
  "bg-face-indigo text-face-indigo-ink",
  "bg-face-violet text-face-violet-ink",
  "bg-face-fuchsia text-face-fuchsia-ink",
  "bg-face-pink text-face-pink-ink",
  "bg-face-slate text-face-slate-ink",
  "bg-face-brown text-face-brown-ink",
] as const;

/** FNV-1a (32 Bit). */
const fnv = (text: string): number =>
  Array.from(text).reduce(
    (sum, char) => Math.imul(sum ^ char.codePointAt(0)!, 0x01000193) >>> 0,
    0x811c9dc5,
  );

/** Die oberen Bits eingefaltet: Bei FNV mischen die unteren, die `%` nimmt, allein zu schlecht. */
const hash = (text: string): number => {
  const sum = fnv(text);
  return (sum ^ (sum >>> 16)) >>> 0;
};

/** Undefined ohne Namen: Der Avatar bleibt grau. */
export const faceColor = (name: string): string | undefined => {
  const key = name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return key ? FACE_COLORS[hash(key) % FACE_COLORS.length] : undefined;
};
