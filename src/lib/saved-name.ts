/**
 * Der Name, unter dem eine Datei gespeichert wird. Browser, Entpacker und Windows lassen
 * verschiedenes weg; es zählt der Name ohne all das:
 * - Steuerzeichen und Zeilentrenner: Browser und Entpacker;
 * - Punkte und Leerraum am Ende: Windows (Win32 naming rules), so landet „setup.exe.“ als „setup.exe“;
 * - den Vokaltrenner U+180E am Ende und Leerraum in der Endung: Firefox (SanitizeFileName in
 *   uriloader/exthandler/nsExternalHelperAppService.cpp);
 * - eine Versionsnummer wie „;1“ am Ende: UnZip 6.0 (mapname in unix/unix.c und win32/win32.c).
 */

const CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;
const VERSION = /;\d*$/;

/**
 * Bis zum letzten Zeichen, das am Ende nicht wegfällt, auch kein leerer Teil eines Pfads
 * („setup.exe/.“ zählt als „setup.exe“): ein Durchgang vom Ende her, denn ein Name aus einer Mail
 * kann beliebig lang sein.
 */
const BEFORE_END = /^.*[^\\/.\s\u180e]/s;
const trimmed = (path: string) => BEFORE_END.exec(path)?.[0] ?? "";

const lastPart = (path: string) =>
  path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

const withoutGaps = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? name : name.slice(0, dot) + name.slice(dot).replace(/\s/g, "");
};

const savedName = (path: string) =>
  withoutGaps(lastPart(trimmed(trimmed(path.replace(CONTROLS, "")).replace(VERSION, ""))));

/** Ein Name ganz und bis zum Nullbyte: Programme lesen ihn verschieden weit. */
export const savedNames = (name: string): string[] =>
  name.includes("\0")
    ? [name, name.slice(0, name.indexOf("\0"))].map(savedName)
    : [savedName(name)];
