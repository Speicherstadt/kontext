/**
 * Signaturen als HTML-Quelltext: was aus Outlook oder Word kommt, bleibt mit Layout-Tabellen und
 * Inline-Styles, wie es ist (der Editor würde es auf sein Schema kürzen, mail-core/rich-text.ts).
 * Gespeichert steht es in einem `<div data-signature-html>`; daran erkennen es die Einstellungen und
 * der Composer, der es als geschlossenen Block einsetzt (mail-core/signature/block.ts).
 *
 * Bilder stecken als `data:` in der Signatur und gehen beim Senden als Teile mit `cid:` hinaus, weil
 * viele Mailprogramme `data:` nicht zeigen. Beim Bearbeiten steht im Quelltext nur ein kurzer Name
 * dafür. Rein, bis auf das Lesen in einem eigenen Dokument, das nichts lädt.
 */
import DOMPurify from "dompurify";
import { base64ToBytes } from "./bytes";
import { FORBIDDEN_TAGS } from "./html";
import { lookup } from "./lookup";
import { fileName, GAP_SELECTOR, nameElement, toGap, unnameElement } from "./signature-gaps";
import { shownWidth } from "./signature-picture";
import { inlineStyles } from "./signature-styles";

export const HTML_MARK = "data-signature-html";
/** An einer Signatur aus dem Editor, sobald sie in einer Mail steht (lib/mail-signature.ts). */
export const TEXT_MARK = "data-signature-text";

const parseDocument = (html: string) => new DOMParser().parseFromString(html, "text/html");
const parse = (html: string) => parseDocument(html).body;

/** Bilder, die Mailprogramme zeigen; SVG gehört nicht dazu. */
const PICTURE_DATA = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=\s]+)$/i;

/** Typ und Bytes eines `data:`-Bilds, oder null: kein Bild oder kein gültiges base64. */
const pictureData = (uri: string): Pick<SignaturePart, "type" | "bytes"> | null => {
  const [, type, data] = PICTURE_DATA.exec(uri) ?? [];
  if (!type || !data) return null;
  try {
    return { type: type.toLowerCase(), bytes: base64ToBytes(data.replace(/\s+/g, "")) };
  } catch {
    return null;
  }
};

const isWebAddress = (src: string) => /^https?:\/\//i.test(src);

/**
 * Ohne Skripte, Event-Attribute, Formulare und Stylesheets (ein `<style>` gälte für die ganze Mail,
 * und viele Mailprogramme verwerfen es). `blob:` bleibt an Bildern: So zeigt der Composer die Bilder
 * eines wieder geöffneten Entwurfs (features/mail/inline-image-urls.ts).
 */
export const cleanSignature = (html: string): string => {
  const purify = DOMPurify();
  purify.addHook("uponSanitizeAttribute", (node, data) => {
    if (node.localName === "img" && data.attrName === "src" && data.attrValue.startsWith("blob:"))
      data.forceKeepAttr = true;
  });
  return purify.sanitize(html, {
    FORBID_TAGS: [...FORBIDDEN_TAGS, "style", "svg", "math", "audio", "video"],
    FORBID_ATTR: ["srcset"],
  });
};

/** Ob die gespeicherte Signatur aus dem HTML-Quelltext kommt. */
export const isHtmlSignature = (html: string): boolean =>
  /^\s*<div\b[^>]*\bdata-signature-html\b/i.test(html);

export const markedSignature = (html: string): string => `<div ${HTML_MARK}="">${html}</div>`;

export const unmarkedSignature = (html: string): string =>
  isHtmlSignature(html) ? (parse(html).firstElementChild?.innerHTML ?? "") : html;

/**
 * Das Zitat einer Mail ohne die Marken ihrer Signaturen (Zitiertes bleibt bearbeitbar) und ohne
 * `data:`-Bilder, die im Text der Mail nur aus der eigenen Signatur kommen. Am Element entfernt,
 * nicht im Text: Eine fremde Mail kann dem Attribut Namen geben, aus denen beim Kürzen wieder eine
 * Marke oder ein `onclick` würde.
 */
export const withoutSignatureMarks = (html: string): string => {
  if (!new RegExp(`${HTML_MARK}|${TEXT_MARK}|data:`, "i").test(html)) return html;
  const body = parse(html);
  for (const element of body.querySelectorAll(`[${HTML_MARK}], [${TEXT_MARK}]`)) {
    element.removeAttribute(HTML_MARK);
    element.removeAttribute(TEXT_MARK);
  }
  for (const img of body.querySelectorAll("img"))
    if (/^\s*data:/i.test(img.getAttribute("src") ?? "")) img.remove();
  return body.innerHTML;
};

const CSS_URL = /url\(\s*(["']?)(.*?)\1\s*\)/gi;

/** Die Adressen eines Attributs: es selbst, dazu jede `url(…)` in einem `style`. */
const addressesOf = ({ value }: Attr): string[] => [
  value,
  ...Array.from(value.matchAll(CSS_URL), ([, , address]) => address!),
];

/** Die Web-Adressen in Signaturen, für die Bilder daraus (knownUrls in lib/html.ts). */
export const webAddressesIn = (signatures: string[]): Set<string> =>
  new Set(
    signatures
      .flatMap((html) => [...parse(html).querySelectorAll("*")])
      .flatMap((element) => [...element.attributes].flatMap(addressesOf))
      .filter(isWebAddress),
  );

/** Der Quelltext, wie man ihn bearbeitet, und die Bilder, für die darin nur ein Name steht. */
export type SignatureSource = { html: string; pictures: Record<string, string> };

const freeName = (taken: string, from = 1): string =>
  new RegExp(`\\bbild-${from}\\b`).test(taken) ? freeName(taken, from + 1) : `bild-${from}`;

/** `image/jpg` ist verbreitet, aber kein Medientyp (IANA: image/jpeg). */
const withMediaType = (html: string) =>
  html.replace(/data:image\/jpg(?=;base64,)/gi, "data:image/jpeg");

const EMBEDDED = /\bsrc\s*=\s*(["'])(data:image\/(?:png|jpe?g|gif|webp);base64,[^"']+)\1/gi;

/**
 * Jedes `data:`-Bild durch einen kurzen Namen ersetzt; der übrige Text bleibt Zeichen für Zeichen.
 * Eines mit unlesbaren Daten bleibt stehen und zählt als fehlend.
 */
export const foldPictures = ({ html, pictures }: SignatureSource): SignatureSource => {
  const match = [...html.matchAll(EMBEDDED)].find(([, , uri]) => pictureData(withMediaType(uri!)));
  if (!match) return { html, pictures };
  const name = freeName(`${html.replace(/data:[^"']+/g, "")} ${Object.keys(pictures).join(" ")}`);
  return foldPictures({
    html: html.replace(match[0], () => `src="${name}"`),
    pictures: { ...pictures, [name]: withMediaType(match[2]!) },
  });
};

export type SignaturePicture = {
  /** Wie es im Quelltext steht: der Name, eine Web-Adresse oder ein Verweis, der hier nicht gilt. */
  src: string;
  /** Alternativtext oder Dateiname, damit man das Bild wiedererkennt; sonst leer. */
  label: string;
  /** Die Breite, in der es gezeigt wird, falls angegeben. */
  width: number | null;
  /** Ohne Verweis (gesperrt aus einer Mail kopiert): das wievielte davon es ist, ab 0. */
  nameless?: number;
  /** `missing`: `cid:` einer alten Mail, ein Pfad aus Word, beschädigte Daten …; dort steht ein Platzhalter. */
  state: "embedded" | "web" | "missing";
};

const stateOf = (src: string, pictures: Record<string, string>): SignaturePicture["state"] => {
  const uri = lookup(pictures, src);
  if (uri) return pictureData(uri) ? "embedded" : "missing";
  return isWebAddress(src) ? "web" : "missing";
};

/** Die Bilder der Signatur in ihrer Reihenfolge, jedes einmal; ohne Verweis ist jedes ein eigenes. */
export const signaturePictures = ({ html, pictures }: SignatureSource): SignaturePicture[] => {
  const all = Array.from(parse(html).querySelectorAll("img"), (img) => {
    const src = img.getAttribute("src") ?? "";
    return {
      src,
      label: img.alt.trim() || fileName(src),
      width: shownWidth(img),
      state: stateOf(src, pictures),
    };
  });
  const nameless = all.filter(({ src }) => !src);
  return all
    .filter(({ src }, index) => !src || all.findIndex((other) => other.src === src) === index)
    .map((picture) =>
      picture.src ? picture : { ...picture, nameless: nameless.indexOf(picture) },
    );
};

/** Ein `<img>` im Quelltext; eines in einem Kommentar zählt nicht. */
const TAGS = /<!--[\s\S]*?-->|<img\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;

/** Setzt `uri` für das `index`-te Bild ohne Verweis ein, das dafür im Quelltext einen Namen bekommt. */
export const fillNameless = (
  { html, pictures }: SignatureSource,
  index: number,
  uri: string,
): SignatureSource => {
  const tag = [...html.matchAll(TAGS)].filter(([text]) => {
    const img = parse(text).querySelector("img");
    return img !== null && !img.getAttribute("src");
  })[index];
  if (!tag) return { html, pictures };
  const name = freeName(`${html} ${Object.keys(pictures).join(" ")}`);
  const named = tag[0]
    .replace(/\ssrc(\s*=\s*(""|''))?(?=[\s/>])/i, "")
    .replace(/^<img/i, (start) => `${start} src="${name}"`);
  return {
    html: `${html.slice(0, tag.index)}${named}${html.slice(tag.index + tag[0].length)}`,
    pictures: { ...pictures, [name]: uri },
  };
};

/** An ihrem Rand beginnt und endet eine Zeile, innen wie außen. */
const BLOCKS = [
  ...["BODY", "DIV", "P", "UL", "OL", "LI", "TABLE", "TD", "TH", "BLOCKQUOTE", "PRE", "HR"],
  ...["H1", "H2", "H3", "H4", "H5", "H6"],
];
/** Zwischen ihren Zeilen und Zellen zeigt eine Tabelle keinen Text. */
const TABLE_PARENTS = ["TABLE", "TBODY", "THEAD", "TFOOT", "TR"];
const endsLine = (neighbour: ChildNode | null, parent: Node) =>
  neighbour?.nodeName === "BR" || BLOCKS.includes((neighbour ?? parent).nodeName);

const endsWithBlock = (node: Node): boolean =>
  BLOCKS.includes(node.nodeName) || (node.lastChild !== null && endsWithBlock(node.lastChild));

/** Loser Text direkt vor einem Block: Im Textteil beendet nur das Ende eines Blocks eine Zeile. */
const followsText = ({ previousSibling: before, nodeName }: ChildNode) =>
  BLOCKS.includes(nodeName) &&
  before !== null &&
  !endsWithBlock(before) &&
  before.nodeType !== Node.COMMENT_NODE &&
  Boolean(before.textContent?.trim());

/**
 * Der Quelltext ohne seine Zeilenumbrüche und Einrückungen, wie man ihn sieht: ein Umbruch ist ein
 * Leerzeichen, am Anfang und Ende einer Zeile nichts. Sonst stünden sie im Textteil der Mail
 * (htmlToText), und Tiptap nähme manche beim Einlesen ganz weg (elementFromString in @tiptap/core),
 * sodass zwei Symbole zusammenrückten. Nur zwischen losem Text und einem Block steht einer: Sonst
 * klebten im Textteil beide aneinander.
 */
const collapseBreaks = (node: Node): void => {
  for (const child of [...node.childNodes]) {
    if (child.nodeType !== Node.TEXT_NODE) {
      if (child.nodeName !== "PRE") collapseBreaks(child);
      if (followsText(child)) child.before("\n");
      continue;
    }
    if (TABLE_PARENTS.includes(node.nodeName)) {
      child.remove();
      continue;
    }
    // Nicht \s: Ein geschütztes Leerzeichen bleibt.
    const text = (child.nodeValue ?? "").replace(/[ \t\r\n]*[\r\n][ \t\r\n]*/g, " ");
    const started = endsLine(child.previousSibling, node) ? text.replace(/^ +/, "") : text;
    const line = endsLine(child.nextSibling, node) ? started.replace(/ +$/, "") : started;
    // Leer ganz weg: So steht vor einem Block, was man davor sieht.
    if (line) child.nodeValue = line;
    else child.remove();
  }
};

const unfold = ({ html, pictures }: SignatureSource, editing: boolean): string => {
  const doc = parseDocument(html);
  inlineStyles(doc);
  const { body } = doc;
  for (const img of body.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    const state = stateOf(src, pictures);
    if (editing) nameElement(img, src);
    else unnameElement(img);
    if (state === "embedded") img.setAttribute("src", lookup(pictures, src)!);
    else if (state === "missing" && editing) toGap(img, src);
    else if (state === "missing") img.replaceWith(img.alt);
    img.removeAttribute("data-cid");
  }
  collapseBreaks(body);
  const style = body.getAttribute("style");
  if (!style) return cleanSignature(body.innerHTML);
  const around = doc.createElement("div");
  around.setAttribute("style", style);
  around.append(...body.childNodes);
  return cleanSignature(around.outerHTML);
};

/**
 * Die Signatur zum Speichern: bereinigt und mit ihren Bildern. Für ein Bild, das noch fehlt, steht
 * sein Alternativtext, nie ein kaputtes Bild. Stile aus `<style>` und vom `<body>` stehen danach an
 * den Elementen.
 */
export const unfoldPictures = (source: SignatureSource): string => unfold(source, false);

/** Dasselbe für Vorschau und Editor: Ein fehlendes Bild ist ein Platzhalter (signature-gaps.ts). */
export const unfoldForEditing = (source: SignatureSource): string => unfold(source, true);

/** In den Editor eingefügtes HTML: Was hier niemand laden kann, ist ein Platzhalter. */
export const pastedWithGaps = (pasted: string): string => {
  const html = withMediaType(pasted);
  const source = foldPictures({ html, pictures: {} });
  const missing = signaturePictures(source).filter(({ state }) => state === "missing");
  if (!missing.length) return html;
  const body = parse(html);
  const gaps = new Set(missing.map(({ src }) => src));
  // Ein Platzhalter, im Editor ausgeschnitten, bringt seinen Verweis schon mit.
  for (const img of body.querySelectorAll(`img:not(${GAP_SELECTOR})`)) {
    const src = img.getAttribute("src") ?? "";
    if (gaps.has(src)) toGap(img, src);
  }
  return body.innerHTML;
};

export type SignaturePart = {
  cid: string;
  name: string;
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
};

/**
 * Für die Mail: jedes `data:`-Bild mit einer Content-ID (`data-cid`, lib/inline-images.ts) und als
 * Datei, die mitgeht. Im Editor zeigt es sich weiter aus seinem `data:`.
 */
export const signatureParts = (
  html: string,
  newCid: () => string,
): { html: string; parts: SignaturePart[] } => {
  if (!/<img\b/i.test(html)) return { html, parts: [] };
  const body = parse(html);
  const parts = Array.from(body.querySelectorAll("img")).flatMap((img, index) => {
    img.removeAttribute("data-cid");
    const picture = pictureData(img.getAttribute("src") ?? "");
    if (!picture) return [];
    const cid = newCid();
    img.setAttribute("data-cid", cid);
    const extension = picture.type === "image/jpeg" ? "jpg" : picture.type.slice("image/".length);
    return [{ ...picture, cid, name: `signatur-${index + 1}.${extension}` }];
  });
  return { html: body.innerHTML, parts };
};

/** Namen, die der Editor für dasselbe anders schreibt, und Hüllen, die nichts zeigen. */
const SAME_TAG: Record<string, string> = { b: "strong", i: "em", strike: "s", del: "s", div: "p" };
const PLAIN_TAGS = ["span", "tbody", "colgroup", "col"];
const SHOWN_ATTRIBUTES = [
  "align",
  "alt",
  "background",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "color",
  "colspan",
  "face",
  "height",
  "href",
  "rowspan",
  "src",
  "valign",
  "width",
];

/** Was man an einem Element sieht: das Element, seine Inline-Styles und Attribute. */
const featuresOf = (element: Element): string[] => {
  const tag = lookup(SAME_TAG, element.localName) ?? element.localName;
  const style = (element as HTMLElement).style;
  return [
    ...(PLAIN_TAGS.includes(tag) ? [] : [tag]),
    ...Array.from(style, (name) => `${name}: ${style.getPropertyValue(name)}`),
    ...SHOWN_ATTRIBUTES.flatMap((name) => {
      const value = element.getAttribute(name);
      return value ? [`${name}=${value}`] : [];
    }),
  ];
};

const allFeatures = (html: string) =>
  Array.from(parse(html).querySelectorAll("*")).flatMap(featuresOf);

/** Ob der Editor aus `html` etwas verworfen hat, das man sieht; `kept` ist, was er daraus machte. */
export const losesFormatting = (html: string, kept: string): boolean => {
  const left = new Set(allFeatures(kept));
  return allFeatures(html).some((feature) => !left.has(feature));
};
