/**
 * Bilder einer Signatur beim Bearbeiten: Jedes trägt am `<img>`, wie es im Quelltext heißt. Eines,
 * das mit dem HTML nicht mitkam (`cid:` einer alten Mail, ein Pfad auf der Festplatte), hat kein
 * `src`; an seiner Stelle steht ein Platzhalter, bis es jemand einfügt (mail-core/signature/gap.ts).
 * Gespeichert und gesendet wird davon nichts. Rein, bis auf das Lesen in einem eigenen Dokument.
 */
const NAME = "data-picture";
const GAP = `img[${NAME}]:not([src])`;

/** Eine Stelle mit einem Bild, an der man eines einfügen kann. */
export const PICTURE_SELECTOR = `[${NAME}]`;
export const GAP_SELECTOR = GAP;

const bodyOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

/** Der Dateiname eines Verweises, damit man das Bild wiedererkennt. */
export const fileName = (src: string) =>
  /^(cid|data|blob):/i.test(src) ? "" : (src.split(/[\\/]/).at(-1) ?? "");

export const pictureSource = (element: Element): string => element.getAttribute(NAME) ?? "";

export const nameElement = (element: Element, src: string): void => element.setAttribute(NAME, src);

/** Was die Vorschau einem Bild gibt, damit es ein Knopf ist (mail-core/signature/preview.tsx). */
const BUTTON = ["role", "tabindex", "aria-label"];

/** Ohne eine Kennzeichnung, die eingefügtes HTML schon mitbringt, etwa aus der Vorschau kopiert. */
export const unnameElement = (element: Element): void => {
  if (!element.hasAttribute(NAME)) return;
  for (const name of [NAME, ...BUTTON]) element.removeAttribute(name);
};

export const toGap = (img: Element, src: string): void => {
  nameElement(img, src);
  img.removeAttribute("src");
};

const withGaps = (html: string, change: (img: HTMLImageElement) => void): string => {
  if (!html.includes(NAME)) return html;
  const body = bodyOf(html);
  for (const img of body.querySelectorAll<HTMLImageElement>(GAP)) change(img);
  return body.innerHTML;
};

/** Die Verweise der Bilder, für die noch ein Platzhalter steht. */
export const gapSources = (html: string): string[] =>
  Array.from(bodyOf(html).querySelectorAll(GAP), pictureSource);

/** Wie die Bilder heißen, für die noch ein Platzhalter steht; ohne Alternativtext und Namen leer. */
export const gapLabels = (html: string): string[] =>
  Array.from(
    bodyOf(html).querySelectorAll<HTMLImageElement>(GAP),
    (img) => img.alt.trim() || fileName(pictureSource(img)),
  );

/** Zum Speichern: Statt eines Platzhalters steht der Alternativtext, nie ein kaputtes Bild. */
export const withoutGaps = (html: string): string =>
  withGaps(html, (img) => img.replaceWith(img.alt));

/** Für den Quelltext: der Verweis wieder dort, wo er stand. */
export const gapsAsSource = (html: string): string =>
  withGaps(html, (img) => {
    img.setAttribute("src", pictureSource(img));
    unnameElement(img);
  });
