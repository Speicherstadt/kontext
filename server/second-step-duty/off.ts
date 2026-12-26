/** Der Notausgang der Kommandozeile (server/second-step-off.ts), ohne deren bun:sqlite. */
import type { AuditLog } from "../company/audit-log";
import type { Db } from "../db";
import { readDuty, saveDuty } from "../second-step-gate/policy";
import type { Expiry } from "./expiry";

const OPERATOR = { id: "server", name: "Kommandozeile auf dem Server", email: "" };

type Reach = Pick<Expiry, "expired" | "releaseAll">;

const namesOf = (people: string[]) => `${people.length} (${people.join(", ")})`;

const NO_KEY =
  "STALWART_ADMIN_KEY fehlt. Ohne den Schlüssel lassen sich abgelaufene Passwörter in Stalwart nicht freigeben.";

/** Wessen Passwort in Mailprogrammen gerade nicht gilt. */
const showExpired = async (expiry: Reach | null): Promise<string> => {
  if (!expiry) return NO_KEY;
  const people = await expiry.expired();
  return people.length
    ? `Das Passwort gilt in Mailprogrammen gerade nicht bei: ${namesOf(people)}.`
    : "Kein Passwort ist deswegen in Stalwart abgelaufen.";
};

/** Auch ohne Pflicht: Ein Abgleich kann ausgefallen sein, bevor Kontext beendet wurde. */
const release = async (expiry: Reach): Promise<string> => {
  const people = await expiry.expired();
  await expiry.releaseAll();
  return people.length ? `Das Passwort gilt wieder überall bei: ${namesOf(people)}.` : "";
};

/**
 * Zurück kommt, was der Person am Terminal zu sagen ist. Wirft, wenn die Pflicht aus ist, aber Passwörter
 * in Stalwart abgelaufen sein können; dann hilft es, den Befehl zu wiederholen.
 */
export const turnOffDuty = async ({
  db,
  audit,
  show,
  expiry,
}: {
  db: Db;
  audit: Pick<AuditLog, "add">;
  show: boolean;
  /** Der Ablauf in Stalwart; null ohne STALWART_ADMIN_KEY. */
  expiry: Reach | null;
}): Promise<string> => {
  // Auch ein unlesbarer Stand lässt sich so beenden.
  const duty = await readDuty(db).catch(() => "unreadable" as const);
  const state = duty === "unreadable" ? "Stichtag nicht lesbar" : `Stichtag ${duty?.from}`;
  if (show) {
    const now = duty
      ? `Die zweite Stufe ist Pflicht, ${state}.`
      : "Die zweite Stufe ist nicht Pflicht.";
    const expired = await showExpired(expiry).catch(
      (error: Error) => `Stalwart antwortet nicht: ${error.message}`,
    );
    return `${now}\n${expired}`;
  }
  if (duty) {
    await saveDuty(db, null);
    await audit.add({
      actor: OPERATOR,
      action: "security.secondStep",
      targets: [],
      details: [{ field: "enabled", value: false }],
    });
  }
  const done = duty
    ? `Die Pflicht zur zweiten Stufe ist aus (${state}). Es gilt sofort.`
    : "Die zweite Stufe ist nicht Pflicht.";
  if (!expiry) {
    if (duty) throw new Error(`${done}\n${NO_KEY}`);
    return `${done} ${NO_KEY}`;
  }
  const freed = await release(expiry).catch((error: Error) => {
    throw new Error(
      `${done}\nAber Passwörter in Stalwart können noch abgelaufen sein: ${error.message}\n` +
        "Sobald Stalwart antwortet, diesen Befehl noch einmal ausführen.",
    );
  });
  return [done, freed || (duty ? "" : "Nichts geändert.")].filter(Boolean).join("\n");
};
