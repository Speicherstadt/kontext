/**
 * The company signature: one template for everybody, with [Name] and [E-Mail] filled in per
 * sender address (Identity, RFC 8621 §6), and [Telefon], [Mobil], [Position], [Abteilung] from
 * what each person entered for it. A line whose placeholder stays empty goes, so nobody's
 * signature reads "Mobil:" with nothing after it. Pure functions.
 */
import type { Identity } from "./mailstore";
import { DROPPED, LINE_END, withoutMissingRows } from "./signature-rows";

export type SignatureTemplate = { html: string; text: string };

/** What a person entered for the signature (Einstellungen → Profil). */
export type SignatureDetails = {
  phone: string;
  mobile: string;
  position: string;
  department: string;
};

export const NO_DETAILS: SignatureDetails = { phone: "", mobile: "", position: "", department: "" };

type Values = SignatureDetails & { name: string; email: string };

const PLACEHOLDERS: [string, keyof Values][] = [
  ["[Name]", "name"],
  ["[E-Mail]", "email"],
  ["[Telefon]", "phone"],
  ["[Mobil]", "mobile"],
  ["[Position]", "position"],
  ["[Abteilung]", "department"],
];

/**
 * So groß darf die HTML-Signatur werden, in UTF-8. Stalwart nimmt je Feld `maxSignatureSize`, von
 * Haus aus 102.400 Bytes (crates/registry/src/schema/structs_impl.rs v1.3.1, geprüft in
 * crates/jmap/src/identity/set.rs); der Rest ist Platz für die eingesetzten Angaben.
 */
export const SIGNATURE_MAX_BYTES = 100_000;

export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Die Signatur einer Identität als HTML; ein anderes Programm kann sie nur als Text ablegen. */
export const signatureHtml = ({
  htmlSignature,
  textSignature,
}: Pick<Identity, "htmlSignature" | "textSignature">): string =>
  htmlSignature ||
  (textSignature ? `<p>${escapeHtml(textSignature).replace(/\r?\n/g, "<br>")}</p>` : "");

/** Whether a line names a placeholder that has no value. */
const lacksValue = (line: string, values: Values) =>
  PLACEHOLDERS.some(([placeholder, key]) => line.includes(placeholder) && !values[key].trim());

const KEYS = new Map(PLACEHOLDERS);
const ANY_PLACEHOLDER = new RegExp(
  PLACEHOLDERS.map(([placeholder]) => placeholder.replace(/[[\]]/g, "\\$&")).join("|"),
  "g",
);

/** In one pass and through a function, so a value goes in as it is: no "$&", no placeholder. */
const fill = (line: string, values: Values) =>
  line.replace(ANY_PLACEHOLDER, (placeholder) => values[KEYS.get(placeholder) as keyof Values]);

export const fillText = (template: string, values: Values): string =>
  template
    .split("\n")
    .filter((line) => !lacksValue(line, values))
    .map((line) => fill(line, values))
    .join("\n");

/** Marks where a line went, so only what that leaves empty goes, not a blank line on purpose. */
const GONE = "\u0000";

/** Empty elements, as long as there are, within what is left of a line that went. */
const withoutEmpty = (html: string) => {
  // let: der Stand vor der Runde; ist er gleich geblieben, ist nichts Leeres mehr da.
  let before = "";
  // let: der Text nach jeder Runde; ein herausgenommenes Element kann seine Hülle leer lassen.
  let after = html;
  while (after !== before) {
    before = after;
    // Eine Zelle bleibt auch leer: Ohne sie rückten die anderen der Zeile auf.
    after = after.replace(/<(?!t[dh]\b)([a-z][a-z0-9]*)\b[^>]*>\s*<\/\1>/gi, "");
  }
  return after;
};

/**
 * HTML lines end with <br> or a closing block such as a paragraph (as the editor writes them). A
 * line without a value loses its text, its icon and its <br>; what it leaves empty goes too: its bold or
 * link, the <br> before it at a paragraph's end, a paragraph of nothing but such lines.
 */
export const fillHtml = (template: string, values: Values): string => {
  const escaped = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, escapeHtml(value)]),
  ) as Values;
  // Without the end of a heading, one before a line that goes would go with it.
  const lines = withoutMissingRows(template, (html) => lacksValue(html, values)).split(LINE_END);
  const kept = lines.map((line) =>
    lacksValue(line, values) || line.includes(DROPPED)
      ? `${GONE}${withoutEmpty((line.match(/<(?!(?:br|img)\b)[^>]*>/gi) ?? []).join(""))}${GONE}`
      : fill(line, escaped),
  );
  return kept
    .join("")
    .replace(
      new RegExp(
        `<br\\s*/?>(?=${GONE}+(?:</(?:p|div|li)>)?${GONE}*$|${GONE}+</(?:p|div|li|td|th)>)`,
        "gi",
      ),
      "",
    )
    .replace(
      new RegExp(`<(p|div|li)\\b[^>]*>(?:\\s|${GONE})*${GONE}(?:\\s|${GONE})*</\\1>`, "gi"),
      "",
    )
    .replaceAll(GONE, "");
};

/** The signature patches for all of one account's sender addresses. */
export const signaturePatches = (
  template: SignatureTemplate,
  identities: Identity[],
  details: SignatureDetails = NO_DETAILS,
): Record<string, Partial<Identity>> =>
  Object.fromEntries(
    identities.map((identity) => {
      const values = { ...details, name: identity.name, email: identity.email };
      return [
        identity.id,
        {
          htmlSignature: fillHtml(template.html, values),
          textSignature: fillText(template.text, values),
        },
      ];
    }),
  );
