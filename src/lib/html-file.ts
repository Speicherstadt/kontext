/**
 * Der Text einer HTML-Datei. Outlook schreibt seine Signaturen (`…\\Signatures\\*.htm`) meist in
 * windows-1252 und nennt das im `<meta>`; ohne die Angabe gilt UTF-8, bei einem BOM dessen Kodierung.
 */
const CHARSET = /<meta\b[^>]*\bcharset\s*=\s*["']?([\w-]+)/i;

const bomOf = ([first, second, third]: Uint8Array): string | undefined => {
  if (first === 0xef && second === 0xbb && third === 0xbf) return "utf-8";
  if (first === 0xff && second === 0xfe) return "utf-16le";
  return first === 0xfe && second === 0xff ? "utf-16be" : undefined;
};

const decoderFor = (label: string) => {
  try {
    return new TextDecoder(label);
  } catch {
    return new TextDecoder();
  }
};

export const decodeHtmlFile = (bytes: Uint8Array): string => {
  // Bis zum <meta> ist alles ASCII, auch in windows-1252.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  return decoderFor(bomOf(bytes) ?? CHARSET.exec(head)?.[1] ?? "utf-8").decode(bytes);
};
