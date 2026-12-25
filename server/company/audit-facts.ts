/**
 * Woraus ein Eintrag im Protokoll entsteht: die Anfrage, die Antwort und die Firma, wie sie vor der Änderung war.
 * Jede Beschreibung (audit-people.ts, audit-settings.ts) nennt die Felder einzeln, die in den
 * Eintrag dürfen. Eine Anfrage kommt nie als Ganzes hinein: Darin stehen Passwörter, Schlüssel und Texte.
 */
import { withoutBidiControls } from "@/lib/bidi";
import type { AuditAction, AuditDetail, AuditField, AuditParty } from "./audit-actions";
import type { About, Loaded } from "./context";

export type Facts = {
  /** Die Firma vor der Änderung. */
  loaded: Loaded;
  /** Der Wert von `:id` im Pfad. */
  id: string;
  body: Record<string, unknown>;
  /** Die Antwort der Route; leer, wenn sie mit einem Fehler endete. */
  answer: Record<string, unknown>;
  /** Was die Route selbst dazu sagt, wo der Pfad nur eine interne Nummer nennt. */
  about: About;
};

export type Described = {
  action: AuditAction;
  targets?: (AuditParty | undefined)[];
  details?: (AuditDetail | null)[];
};

/** null: Die Anfrage hat nichts geändert, etwa ein Löschen von etwas, das es nicht mehr gab. */
export type Describe = (facts: Facts) => Described | null;

const MAX_TEXT = 320;
/** So viele Namen nennt eine Einzelheit; dahinter steht nur, wie viele es noch sind. */
const MAX_LIST = 20;
/** Ohne Bidi-Steuerzeichen: Eines in einem Namen zeichnete den Rest des Eintrags verkehrt herum. */
export const text = (value: unknown): string =>
  typeof value === "string" ? withoutBidiControls(value).trim().slice(0, MAX_TEXT) : "";

export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(text).filter(Boolean) : [];

export const sizeOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** Eine Einzelheit, oder null, wo es nichts zu nennen gibt. */
export const detail = (field: AuditField, value: unknown): AuditDetail | null => {
  if (typeof value === "boolean" || typeof value === "number") return { field, value };
  if (Array.isArray(value)) {
    const list = strings(value);
    const more = list.length - MAX_LIST;
    const shown = more > 0 ? [...list.slice(0, MAX_LIST), `+${more}`] : list;
    return shown.length ? { field, value: shown } : null;
  }
  const short = text(value);
  return short ? { field, value: short } : null;
};

/** „Zugangsdaten erneuert“: dass etwas Geheimes neu ist, nie was. */
export const renewed = (secret: unknown): AuditDetail | null =>
  text(secret) ? { field: "credentials", value: true } : null;

/** Eine Person oder ein gemeinsames Postfach der Firma. */
export const partyOf = (loaded: Loaded, id: unknown): AuditParty | undefined => {
  const person = loaded.company.employees.find((employee) => employee.id === id);
  if (person) return { id: person.id, name: person.fullName, email: person.email };
  const mailbox = loaded.company.mailboxes.find((candidate) => candidate.id === id);
  return mailbox && { id: mailbox.id, name: mailbox.description, email: mailbox.email };
};

/** Wem ein Umzug gilt; ist das Konto inzwischen weg, bleibt die Adresse, die der Umzug kennt. */
export const partyOfMove = (
  loaded: Loaded,
  { accountId, accountEmail }: { accountId: string; accountEmail: string },
): AuditParty => partyOf(loaded, accountId) ?? { id: accountId, name: "", email: accountEmail };

export const partiesOf = (loaded: Loaded, ids: unknown): AuditParty[] =>
  strings(ids).flatMap((id) => partyOf(loaded, id) ?? []);

/** Wie ein Konto in einer Einzelheit heißt. */
export const nameOf = (party: AuditParty | undefined): string => party?.name || party?.email || "";
export const namesOf = (parties: AuditParty[]): string[] => parties.map(nameOf);

type Details = (facts: Facts) => (AuditDetail | null)[];

/** Ohne eine Einzelheit steht da, dass sich nichts unterschied: Der Dialog wurde nur gespeichert. */
export const orUnchanged = (details: (AuditDetail | null)[]): (AuditDetail | null)[] =>
  details.some(Boolean) ? details : [detail("unchanged", true)];

/** Eine Einstellung der ganzen Firma, ohne betroffenes Konto. */
export const setting =
  (action: AuditAction, details: Details = () => []): Describe =>
  (facts) => ({ action, details: details(facts) });

/** Eine Änderung an dem Konto, das der Pfad oder die Route nennt. */
export const onAccount =
  (action: AuditAction, details: Details = () => []): Describe =>
  (facts) => ({
    action,
    targets: [facts.about.account ?? partyOf(facts.loaded, facts.id)],
    details: details(facts),
  });

/** Entfernt etwas mit Namen; kannte die Route es nicht, hat sich nichts geändert. */
export const removal =
  (action: AuditAction): Describe =>
  ({ about }) =>
    about.name ? { action, details: [detail("name", about.name)] } : null;

export const enabled = ({ body }: Facts) => detail("enabled", body.enabled);
/** 0 Tage heißt bei Chat „unbegrenzt“, bei Stalwarts Aufbewahrungen „nichts behalten“. */
export const days = ({ body }: Facts) => detail("days", Number(body.days ?? 0));
