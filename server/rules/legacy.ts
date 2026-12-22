/**
 * The out-of-office reply from before Stalwart 1.2. VacationResponse wrote it as a Sieve script
 * named "vacation"; 1.2 keeps its reply in "managed" and neither takes the old script over nor
 * shows its text (crates/jmap/src/vacation/get.rs). Kontext reads subject, dates and text back
 * from the script, so the next save carries them into "managed" before the old script goes. The
 * script is the one 1.1 built (`build_script` in crates/jmap/src/vacation/set.rs of v1.1.1):
 *
 *   require ["vacation", "relational", "date"];
 *   if currentdate :value "ge" "iso8601" "<from>" {
 *   if currentdate :value "le" "iso8601" "<to>" {
 *   vacation :mime :subject "<subject>" "<MIME body>";
 *   }}
 */
import PostalMime from "postal-mime";
import type { Vacation } from "./filters";

export const LEGACY_VACATION_SCRIPT = "vacation";

/**
 * Eine Sieve-Zeichenkette in Anführungszeichen ab `start` (dem öffnenden Zeichen): der Text und wo
 * sie endet. Ein Backslash nimmt das nächste Zeichen mit, was es auch ist (RFC 5228 §2.4.2); das
 * erste Anführungszeichen ohne Backslash davor schließt. Stück für Stück statt mit einem einzigen
 * Muster: eine Wiederholung über den ganzen Text bricht bei sehr langen Texten an der Grenze der
 * Regex-Maschine ab.
 */
const quoted = (script: string, start: number): { text: string; end: number } | null => {
  const rest = script.slice(start + 1);
  for (const mark of rest.matchAll(/\\[\s\S]?|"/g)) {
    if (mark[0] !== '"') continue;
    const text = rest.slice(0, mark.index).replace(/\\([\s\S])/g, "$1");
    return { text, end: start + 2 + mark.index };
  }
  return null;
};

/**
 * Was auf `vacation :mime ` folgt: der Betreff, falls das Skript einen hat, und wo der Text
 * beginnt.
 */
const subjectAt = (
  script: string,
  position: number,
): { subject: string | null; position: number } | null => {
  if (!script.startsWith(":subject ", position)) return { subject: null, position };
  const value = quoted(script, position + ":subject ".length);
  return value && { subject: value.text, position: value.end + 1 };
};

const dateAfter = (script: string, relation: "ge" | "le"): string | null =>
  new RegExp(`currentdate :value "${relation}" "iso8601" "([^"]+)"`).exec(script)?.[1] ?? null;

/** The reply the old script sends, or null for a script that is not one. */
export const readLegacyReply = async (
  script: string,
): Promise<Omit<Vacation, "isEnabled"> | null> => {
  const command = script.indexOf("vacation :mime ");
  if (command < 0) return null;
  const head = subjectAt(script, command + "vacation :mime ".length);
  if (!head) return null;
  const body = script[head.position] === '"' ? quoted(script, head.position) : null;
  if (!body) return null;
  const mail = await PostalMime.parse(body.text);
  return {
    subject: head.subject,
    fromDate: dateAfter(script, "ge"),
    toDate: dateAfter(script, "le"),
    textBody: mail.text?.replace(/\r?\n$/, "") ?? null,
    htmlBody: mail.html ?? null,
  };
};
