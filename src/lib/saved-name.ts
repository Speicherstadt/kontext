/**
 * Der Name, unter dem eine Datei gespeichert wird: Browser und Entpacker lassen Steuerzeichen und
 * Zeilentrenner weg, Windows die Punkte und Leerzeichen am Ende (Win32 naming rules). So landet
 * „setup.exe.“ als „setup.exe“.
 */

const CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}]/gu;

/** Bis zum letzten Zeichen, das weder Punkt noch Leerraum ist: ein Durchgang vom Ende her. */
const BEFORE_END = /^.*[^.\s]/s;

const cleaned = (part: string) => BEFORE_END.exec(part.replace(CONTROLS, ""))?.[0] ?? "";

/** Der letzte Teil eines Pfads, von dem etwas übrig bleibt: „setup.exe/.“ zählt als „setup.exe“. */
const lastPart = (path: string) =>
  path
    .split(/[\\/]/)
    .map(cleaned)
    .findLast((part) => part !== "") ?? "";

/** Ein Name ganz und bis zum Nullbyte: Programme lesen ihn verschieden weit. */
export const savedNames = (name: string): string[] =>
  name.includes("\0") ? [name, name.slice(0, name.indexOf("\0"))].map(lastPart) : [lastPart(name)];
