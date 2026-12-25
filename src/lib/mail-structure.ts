/**
 * The MIME tree of a mail sent over JMAP (RFC 8621 §4.6, `bodyStructure`): text and HTML as
 * alternatives, the HTML in multipart/related with the images it shows (Content-ID, inline), the
 * files after it in multipart/mixed. Stalwart builds no multipart/related from `attachments`
 * with a `cid` alone (it puts them into the mixed part, where Outlook lists them as files), so
 * the tree is given whole. Pure.
 */

/** `charset`: der Zeichensatz eines Textes, wie ihn seine Mail nannte (`charsetOf`). */
export type StructureFile = { blobId: string; name: string; type: string; charset?: string };
export type StructureImage = StructureFile & { cid: string };

/**
 * Der Zeichensatz, den ein Textanhang beim Weiterleiten behält; ohne ihn rät das Mailprogramm der
 * Empfänger, und Umlaute werden falsch. „us-ascii“ steht für „nicht genannt“ (RFC 8621 §4.1.4) und
 * bliebe bei einer UTF-8-Datei falsch. Er kommt aus einer fremden Mail: nur die Zeichen eines Namens.
 */
export const charsetOf = ({
  type,
  charset,
}: {
  type: string;
  charset?: string | null;
}): { charset?: string } =>
  /^text\//i.test(type) &&
  charset &&
  /^[\w.:+-]{1,40}$/.test(charset) &&
  charset.toLowerCase() !== "us-ascii"
    ? { charset }
    : {};

/** The parts `bodyValues` holds: "text" and "html". */
export const bodyStructureOf = (files: StructureFile[], images: StructureImage[] = []) => {
  const html = { partId: "html", type: "text/html" };
  const alternative = {
    type: "multipart/alternative",
    subParts: [
      { partId: "text", type: "text/plain" },
      images.length
        ? {
            type: "multipart/related",
            subParts: [
              html,
              ...images.map(({ blobId, name, type, cid }) => ({
                blobId,
                name,
                type,
                cid,
                disposition: "inline",
              })),
            ],
          }
        : html,
    ],
  };
  return files.length
    ? {
        type: "multipart/mixed",
        subParts: [
          alternative,
          ...files.map(({ blobId, name, type, charset }) => ({
            blobId,
            name,
            type,
            ...(charset && { charset }),
            disposition: "attachment",
          })),
        ],
      }
    : alternative;
};
