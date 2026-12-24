/** Stalwarts Alphabet für Kennungen (Base32, Wert 0 bis 31 je Zeichen). */
const ALPHABET = "abcdefghijklmnopqrstuvwxyz792013";

/**
 * Der Teil der Kennung, den eine Mail behält. In Stalwart ist die Kennung eine Zahl aus 64 Bit, die
 * oberen 32 nennen die Unterhaltung, die unteren die Mail (crates/types/src/id.rs in 1.3.1). Legt es
 * zwei Unterhaltungen zusammen, bekommt die Mail also eine neue Kennung, während gemerkte Zeiten und
 * der Versand die alte behalten. Nur zum Vergleichen, nicht für Anfragen; andere Kennungen bleiben,
 * wie sie sind.
 */
export const mailPart = (emailId: string): string => {
  // Sechs Zeichen sind 30 Bit; vom siebten gehören die unteren zwei noch zur Mail.
  const [, seventh, rest] = emailId.match(/^[a-z0-379]{0,6}([a-z0-379])([a-z0-379]{6})$/) ?? [];
  if (!seventh || !rest) return emailId;
  const top = ALPHABET[ALPHABET.indexOf(seventh) % 4];
  // Führende Nullen („a“) schreibt Stalwart nicht.
  return `${top}${rest}`.replace(/^a+(?=.)/, "");
};

/** Schlüssel einer Mail über Konten hinweg, der das Zusammenlegen ihrer Unterhaltung übersteht. */
export const mailKey = (accountId: string, emailId: string) => `${accountId}/${mailPart(emailId)}`;
