/**
 * Unsubscribing from a newsletter by its List-Unsubscribe header (RFC 2369): with one click
 * (RFC 8058: an https address and "List-Unsubscribe=One-Click"), else by mail, else on the
 * sender's web page. Pure, for the app and the server.
 */
export type UnsubscribeWay =
  | { kind: "one-click"; url: string }
  | { kind: "mail"; to: string; subject: string; body: string }
  | { kind: "web"; url: string };

const ONE_CLICK = /^\s*List-Unsubscribe\s*=\s*One-Click\s*$/i;

/**
 * Genau ein Empfänger, wie ihn der Versand braucht. RFC 6068 §2 erlaubt mehrere, mit Komma getrennt;
 * eine Abmeldung geht aber an eine Adresse.
 */
const ADDRESS = /^[^\s\p{Cc}@,;<>]+@[^\s\p{Cc}@,;<>]+$/u;

/**
 * Die Mail, die ein mailto-Eintrag verlangt; null, wenn er keine lesbare Adresse nennt. Ein „+“ ist
 * hier ein Plus (RFC 6068 §5), `searchParams` läse es als Leerzeichen; Leerraum in der Adresse zählt
 * nicht mit (RFC 2369 §2), auch nicht der vor dem „?“, den Bun als %20 liest.
 */
const mailWay = (url: string): UnsubscribeWay | null => {
  try {
    const { pathname, searchParams } = new URL(url.replaceAll("+", "%2B"));
    const to = decodeURIComponent(pathname.replaceAll(" ", "")).trim();
    if (!ADDRESS.test(to)) return null;
    return {
      kind: "mail",
      to,
      subject: searchParams.get("subject") || "unsubscribe",
      body: searchParams.get("body") || "unsubscribe",
    };
  } catch {
    return null;
  }
};

const isReadable = (url: string): boolean => {
  try {
    return Boolean(new URL(url));
  } catch {
    return false;
  }
};

/** Der beste Weg, den die Kopfzeile nennt, oder keiner. Was sich nicht lesen lässt, zählt nicht. */
export const unsubscribeWay = (
  urls: string[] | null | undefined,
  post: string | null | undefined,
): UnsubscribeWay | null => {
  const list = (urls ?? []).map((url) => url.trim());
  const web = list.filter((url) => /^https?:\/\//i.test(url) && isReadable(url));
  const https = web.find((url) => /^https:/i.test(url));
  if (https && post && ONE_CLICK.test(post)) return { kind: "one-click", url: https };
  const mail = list.filter((url) => /^mailto:/i.test(url)).map(mailWay);
  return mail.find((way) => way !== null) ?? (web[0] ? { kind: "web", url: web[0] } : null);
};
