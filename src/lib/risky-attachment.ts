/**
 * Whether an attachment is the kind malware comes as: a program, a disk image, an HTML form,
 * Office with macros, a name that lies about what the file is, or a ZIP file with any of that
 * inside or a password on it. Only a warning: Kontext blocks nothing (a supplier's installer
 * must still arrive); blocking and virus scanning belong on the mail server.
 *
 * The extensions are those marked BAD in Stalwart's spam filter, so that both mean the same:
 * stalwartlabs/spam-filter v3.0.5, lists/file_extensions.txt. Stalwart only adds 2 points for
 * one (MIME_BAD_EXTENSION, lists/scores.txt), so such a mail still lands in the inbox. Only
 * Office with macros goes further, see MACROS.
 */
import { extensionOf } from "./attachment-kind";
import { dangerousContent, fitsExtension, HEAD_LENGTH } from "./file-signature";
import { lookup } from "./lookup";
import { isTnef, MAX_TNEF_FILES, tnefFiles } from "./tnef";
import { tnefNames } from "./tnef-names";
import { listZip } from "./zip-listing";

export type RiskReason =
  | "program"
  | "macro"
  | "webpage"
  | "diskImage"
  | "disguised"
  | "hiddenDirection"
  | "typeMismatch"
  | "contentMismatch"
  | "encryptedArchive"
  | "riskyInArchive"
  | "archiveInArchive"
  | "unreadableArchive"
  | "namesDiffer";

const words = (list: string) => new Set(list.trim().split(/\s+/));

/** Stalwart's BAD list without the groups below: programs, scripts, shortcuts, installers. */
const PROGRAMS = words(`
  bat chm com exe hta jar lnk scr ace arj asx cab sfx vst vss ade adp cmd cpl ins isp js jse
  lib mde msc msi msp mst nsh pif sct shb sys vb vbe vbs vxd wsc wsh app asp bas cnt csh
  diagcab fxp gadget grp hlp hpj inf its jnlp ksh mad maf mag mam maq mar mas mat mau mav maw
  mcf mda mdb mdt mdw mdz msh msh1 msh2 mshxml msh1xml msh2xml msu ops osd pcd pl plg prf prg
  printerexport ps1 ps1xml ps2 ps2xml psc1 psc2 psd1 psdm1 pst reg scf shs theme url vbp
  vsmacros vsw webpnp website ws xbap xll xnk
`);
/**
 * Office with macros: the extensions Microsoft's "Security notes for Office solution developers"
 * (learn.microsoft.com) name as macro-enabled. Stalwart's BAD list has only docm, xlsm and pptm,
 * so Kontext also warns about templates, add-ins and slide shows Stalwart lets pass.
 */
const MACROS = words("docm dotm xlsm xltm xlam pptm potm ppam ppsm");
const WEBPAGES = words("htm html shtm shtml");
const DISK_IMAGES = words("iso");

/** Archives (Stalwart's AR, plus 7z, gz and tar): one inside a ZIP hides what it holds. */
const ARCHIVES = words("ace arj cab 7x alz bz2 egg lz rar xz zip 7z gz tgz tar");

/** What a disguised program pretends to be: "rechnung.pdf.exe". */
const DOCUMENTS = words(`
  pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt csv jpg jpeg png gif tif tiff heic mp3
  mp4 mov wav zip
`);

/** The types Stalwart expects for these extensions (file_extensions.txt). */
const KNOWN_TYPES: Record<string, string[]> = {
  pdf: ["application/pdf", "application/x-pdf"],
  txt: ["text/plain", "message/disposition-notification", "text/rfc822-headers"],
};

/**
 * Controls that change the direction of text: "Rechnung‮fdp.exe" shows as
 * "Rechnungexe.pdf". U+061C, U+200E/F, U+202A–U+202E, U+2066–U+2069 (Unicode UAX #9).
 */
const DIRECTION_CONTROLS = /[؜‎‏‪-‮⁦-⁩]/;

/**
 * A name to show: each direction control as "⟨U+202E⟩", so the name reads as it is stored and
 * not as the sender wants it seen ("Rechnung⟨U+202E⟩fdp.exe", not "Rechnungexe.pdf").
 */
export const shownName = (name: string): string =>
  name.replace(
    new RegExp(DIRECTION_CONTROLS.source, "g"),
    (char) => `⟨U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}⟩`,
  );

const OCTETS = "application/octet-stream";

/**
 * Types that say nothing about the file, as mailers and web servers send them for "just save
 * it": octet-stream (RFC 2046 §4.5.1) and the non-standard download types. For these the first
 * bytes decide instead of the type.
 */
const GENERIC_TYPES = new Set([
  OCTETS,
  "application/x-download",
  "application/download",
  "application/force-download",
  "binary/octet-stream",
]);

const baseType = (type: string) => (type.split(";")[0] ?? "").trim().toLowerCase();

const badExtension = (extension: string): RiskReason | null => {
  if (MACROS.has(extension)) return "macro";
  if (WEBPAGES.has(extension)) return "webpage";
  if (DISK_IMAGES.has(extension)) return "diskImage";
  return PROGRAMS.has(extension) ? "program" : null;
};

/** Bis zum letzten Zeichen, das weder Punkt noch Leerzeichen ist: ein Durchgang vom Ende her. */
const BEFORE_DOTS = /^.*[^. ]/s;

/**
 * The name as Windows saves it: dots and spaces at the end are dropped (Win32 naming rules), so
 * "setup.exe." lands as "setup.exe".
 */
const savedName = (name: string) => BEFORE_DOTS.exec(name)?.[0] ?? "";

/** The extension of the last part of a path inside an archive, as Windows saves it. */
const extensionOfPath = (path: string) => extensionOf(savedName(path.split("/").pop() ?? ""));

/** What a file's name alone gives away. */
const nameRisk = (name: string): RiskReason | null => {
  if (DIRECTION_CONTROLS.test(name)) return "hiddenDirection";
  const base = savedName(name.split("/").pop() ?? "");
  const reason = badExtension(extensionOf(base));
  if (!reason) return null;
  const inner = extensionOf(base.slice(0, base.lastIndexOf(".")));
  return DOCUMENTS.has(inner) ? "disguised" : reason;
};

/** What the first bytes of a file with a generic type show against its extension. */
const contentRisk = (extension: string, head: Uint8Array): RiskReason | null =>
  dangerousContent(head) ?? (fitsExtension(extension, head) === false ? "contentMismatch" : null);

/**
 * Whether the first bytes decide instead of the type, and so are worth reading: a document (by
 * its name) with a generic type.
 */
export const needsHead = (type: string, name: string | null): boolean =>
  !!name &&
  GENERIC_TYPES.has(baseType(type)) &&
  DOCUMENTS.has(extensionOf(savedName(name))) &&
  !nameRisk(name);

/**
 * The risk an attachment's name and type show. With `head`, the first bytes (HEAD_LENGTH), they
 * decide where `needsHead` says so; without them, or for anything else, the type does.
 */
export const fileRisk = (
  type: string,
  name: string | null,
  head?: Uint8Array,
): RiskReason | null => {
  if (!name) return null;
  const extension = extensionOf(savedName(name));
  if (head && needsHead(type, name)) return contentRisk(extension, head);
  const known = lookup(KNOWN_TYPES, extension);
  const base = baseType(type);
  if (known && base !== OCTETS && !known.includes(base)) return "typeMismatch";
  return nameRisk(name);
};

/** Larger archives are not fetched just to look inside; they get no warning. */
export const ZIP_CHECK_LIMIT = 25 * 1024 * 1024;

const ZIP_TYPES = new Set(["application/zip", "application/x-zip-compressed"]);

const isZip = (type: string, name: string | null) =>
  ZIP_TYPES.has(baseType(type)) || extensionOf(savedName(name ?? "")) === "zip";

export const needsZipCheck = (type: string, name: string | null, size: number): boolean =>
  isZip(type, name) && size <= ZIP_CHECK_LIMIT;

/** Was die Namen der Dateien in einem Archiv zeigen: eine riskante oder ein weiteres Archiv. */
const packedNamesRisk = (names: string[]): RiskReason | null => {
  if (names.some((name) => nameRisk(name))) return "riskyInArchive";
  return names.some((name) => ARCHIVES.has(extensionOfPath(name))) ? "archiveInArchive" : null;
};

/**
 * The risk of what a ZIP file holds: names that differ between directory and local header, a
 * password, a risky file, another archive.
 */
export const zipRisk = (bytes: Uint8Array): RiskReason | null => {
  const listing = listZip(bytes);
  if (!listing.ok) return "unreadableArchive";
  if (listing.namesDiffer) return "namesDiffer";
  const files = listing.entries.filter((entry) => !entry.name.endsWith("/"));
  if (files.some((entry) => entry.encrypted)) return "encryptedArchive";
  return packedNamesRisk(files.map((entry) => entry.name));
};

/**
 * Mit mehr als MAX_TNEF_FILES Dateien, die Kontext nicht einzeln zeigt, gilt eine winmail.dat wie
 * ein ZIP, das sich nicht lesen lässt. Mehrere einer Mail zählen zusammen (features/mail/winmail.ts).
 */
export const tnefCountRisk = (files: number): RiskReason | null =>
  files > MAX_TNEF_FILES ? "unreadableArchive" : null;

/** Ein Name, wie Entpacker ihn lesen: ganz und, wie bei einem ZIP, bis zum Nullbyte. */
const readings = (name: string): string[] => {
  const zero = name.indexOf("\0");
  return zero < 0 ? [name] : [name, name.slice(0, zero)];
};

/**
 * Das Risiko einer winmail.dat, die gepackt dasteht: nach dem, was sie enthält, wie bei einem ZIP.
 * Es zählt jeder Name darin, weil offen ist, welchen das Programm nimmt, das sie entpackt.
 */
export const tnefRisk = (bytes: Uint8Array): RiskReason | null => {
  const files = tnefFiles(bytes);
  const tooMany = files && tnefCountRisk(files.length);
  if (tooMany) return tooMany;
  const names = files && tnefNames(bytes);
  return names ? packedNamesRisk(names.flatMap(readings)) : "unreadableArchive";
};

/**
 * The risk of a file whose bytes are already at hand, such as one decrypted in the browser: what
 * its name and type show (for a document with a generic type, its first bytes, as on the cards),
 * and for a ZIP file or a winmail.dat what it holds. Nothing has to be fetched, so a ZIP file of
 * any size is opened.
 */
export const loadedFileRisk = (file: {
  type: string;
  name: string | null;
  bytes: Uint8Array;
}): RiskReason | null => {
  const risk =
    fileRisk(file.type, file.name, file.bytes.subarray(0, HEAD_LENGTH)) ??
    // Vor dem ZIP: Name und Typ bestimmt der Absender, eine Datei kann nach beidem aussehen.
    (isTnef(file.type, file.name) ? tnefRisk(file.bytes) : null);
  return risk ?? (isZip(file.type, file.name) ? zipRisk(file.bytes) : null);
};
