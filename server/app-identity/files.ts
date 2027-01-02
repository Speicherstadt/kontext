/**
 * Die zwei Dateien der App, in denen Name und Symbol der Instanz stehen: die Seite (index.html) und das
 * Manifest. Gebaut sind sie für „Kontext“ in Grau; hier kommt beides beim Ausliefern hinein. Die installierte
 * App liest sie ohne JavaScript, beim Installieren und wenn der Browser nach Änderungen sieht.
 */
import { type AppIdentity, iconsOf, KONTEXT } from "../../src/lib/app-identity";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (sign) => ENTITIES[sign]!);

/** Nur im Kopf der Seite: Danach steht nichts, was den Namen trägt. */
export const pageFor = (html: string, { name, color }: AppIdentity): string => {
  const shown = escapeHtml(name);
  // Als Funktion, weil „$&“ in einem Namen sonst eine Anweisung an replace wäre.
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${shown}</title>`)
    .replace(
      /(<meta name="(?:application-name|apple-mobile-web-app-title)" content=")[^"]*/g,
      (_, start: string) => `${start}${shown}`,
    )
    .replace(
      /(<link rel="(?:icon|apple-touch-icon)" href=")(\/[^"]*)/g,
      (_, start: string, path: string) => `${start}${iconsOf(color)}${path}`,
    );
};

type Manifest = { name: string; short_name: string; icons: { src: string }[] };

export const manifestFor = (manifest: string, { name, color }: AppIdentity): string => {
  const built = JSON.parse(manifest) as Manifest;
  return JSON.stringify({
    ...built,
    name,
    short_name: name,
    icons: built.icons.map((icon) => ({ ...icon, src: `${iconsOf(color)}${icon.src}` })),
  });
};

const isKontext = ({ name, color }: AppIdentity) =>
  name === KONTEXT.name && color === KONTEXT.color;

/**
 * Die Antwort auf `path` mit Name und Symbol der Instanz; null, wenn die gebaute Datei schon stimmt oder nichts
 * davon enthält. `textOf` liest eine gebaute Datei, null, wenn es sie nicht gibt.
 */
export const createOwnFiles =
  (identity: () => Promise<AppIdentity>, textOf: (file: string) => Promise<string | null>) =>
  async (path: string): Promise<Response | null> => {
    const isManifest = path === "/manifest.webmanifest";
    if (!isManifest && path !== "/" && path !== "/index.html") return null;
    const own = await identity();
    if (isKontext(own)) return null;
    const built = await textOf(isManifest ? "manifest.webmanifest" : "index.html");
    if (built === null) return null;
    return new Response(isManifest ? manifestFor(built, own) : pageFor(built, own), {
      headers: {
        "cache-control": "no-cache",
        "content-type": isManifest ? "application/manifest+json" : "text/html; charset=UTF-8",
      },
    });
  };
