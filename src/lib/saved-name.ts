/**
 * Der Name, unter dem eine Datei gespeichert wird: Browser und Entpacker lassen Steuerzeichen und
 * Zeilentrenner weg, Windows die Punkte und Leerzeichen am Ende (Win32 naming rules). So landet
 * „setup.exe.“ als „setup.exe“.
 */

const CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;

/**
 * Bis zum letzten Zeichen, das weder Punkt noch Leerraum noch Trenner ist: ein Durchgang vom Ende
 * her, denn ein Name aus einer Mail kann beliebig lang sein.
 */
const BEFORE_END = /^.*[^.\s\\/]/s;

/** Der letzte Teil eines Pfads, von dem etwas übrig bleibt: „setup.exe/.“ zählt als „setup.exe“. */
const lastPart = (path: string) => {
  const kept = BEFORE_END.exec(path.replace(CONTROLS, ""))?.[0] ?? "";
  return kept.slice(Math.max(kept.lastIndexOf("/"), kept.lastIndexOf("\\")) + 1);
};

/** Ein Name ganz und bis zum Nullbyte: Programme lesen ihn verschieden weit. */
export const savedNames = (name: string): string[] =>
  name.includes("\0") ? [name, name.slice(0, name.indexOf("\0"))].map(lastPart) : [lastPart(name)];
