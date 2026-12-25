/**
 * Der Vermerk sagt, womit sich jemand angemeldet hat, nicht, ob es diese zweite Stufe noch gibt: Ein Code
 * lässt sich ausschalten, ohne dass Stalwart eine Anmeldung beendet. Solange es die Pflicht gibt,
 * vergleicht der Server darum alle paar Minuten die Vermerke mit den Konten, mit einem Aufruf für alle,
 * und nimmt weg, was nicht mehr stimmt. Dazu endet am Stichtag, was in Dokumente (Schreibzeug) noch
 * angemeldet ist: Dokumente fragt Kontext nach der Anmeldung nicht mehr.
 *
 * - Antwortet Stalwart nicht, bleibt alles, wie es ist; der nächste Durchgang holt es nach.
 * - Prüft ein fremdes Verzeichnis (LDAP, SQL) die Passwörter, sieht sich Stalwart keinen Code an: Dann
 *   zählt keiner.
 */
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { chunk } from "../../src/lib/chunk";
import { type StalwartAccount, secondStepOf } from "../company/accounts";
import type { Db } from "../db";
import { session, stalwartGrant, user } from "../db/schema";
import type { Person } from "../documents/schreibzeug";
import type { SecondStep } from "../second-step";
import { readDuty, saveDuty } from "./policy";

export type RecheckDeps = {
  db: Db;
  listAccounts: () => Promise<StalwartAccount[]>;
  /** Ob ein fremdes Verzeichnis die Passwörter prüft. */
  externalDirectory: () => Promise<boolean>;
  /** Meldet eine Person in Dokumente überall ab; null ohne Dokumente. */
  endDocuments: ((person: Person) => Promise<void>) | null;
  now?: () => number;
};

const SET: Record<ReturnType<typeof secondStepOf>, SecondStep[]> = {
  none: [],
  code: ["code"],
  passkey: ["passkey"],
  both: ["code", "passkey"],
};

/** So viele Sitzungen nennt eine Änderung (SQLite begrenzt die Werte je Anweisung). */
const PIECE = 500;

const personOf = { id: user.id, email: user.email, name: user.name };

export const createSecondStepRecheck = (deps: RecheckDeps) => {
  const { db, listAccounts, externalDirectory, endDocuments, now = Date.now } = deps;

  /** Alle Vermerke, die an der Einrichtung bei Stalwart hängen; „sso“ gilt beim Anmeldedienst. */
  const marks = (before: Date) =>
    db
      .select({
        ...personOf,
        sessionId: stalwartGrant.sessionId,
        secondStep: stalwartGrant.secondStep,
      })
      .from(stalwartGrant)
      .innerJoin(session, eq(session.id, stalwartGrant.sessionId))
      .innerJoin(user, eq(user.id, session.userId))
      .where(
        and(
          inArray(stalwartGrant.secondStep, ["code", "passkey"]),
          // Wer sich während der Frage anmeldet, hat vielleicht gerade erst eingerichtet.
          lt(stalwartGrant.updatedAt, before),
        ),
      );

  /** Nimmt überholte Vermerke weg; die Personen, die es trifft. */
  const clearOutdated = async (): Promise<Person[]> => {
    const before = new Date(now());
    const [accounts, external] = await Promise.all([listAccounts(), externalDirectory()]);
    const has = new Map(
      accounts.map((account) => [
        account.emailAddress?.toLowerCase(),
        external ? [] : SET[secondStepOf(account)],
      ]),
    );
    // Ein Konto, das nicht (mehr) so heißt, sagt nichts über die Anmeldung; ist es weg, gilt sie bei
    // Stalwart ohnehin nicht mehr.
    const outdated = (await marks(before)).filter(({ email, secondStep }) => {
      const known = has.get(email.toLowerCase());
      return known && secondStep && !known.includes(secondStep);
    });
    for (const piece of chunk(outdated, PIECE)) {
      const ids = piece.map(({ sessionId }) => sessionId);
      await db
        .update(stalwartGrant)
        .set({ secondStep: null })
        .where(and(inArray(stalwartGrant.sessionId, ids), lt(stalwartGrant.updatedAt, before)));
    }
    return outdated;
  };

  const withoutSecondStep = (): Promise<Person[]> =>
    db
      .select(personOf)
      .from(stalwartGrant)
      .innerJoin(session, eq(session.id, stalwartGrant.sessionId))
      .innerJoin(user, eq(user.id, session.userId))
      .where(isNull(stalwartGrant.secondStep));

  const endAll = async (people: Person[]) => {
    const each = new Map(people.map(({ id, email, name }) => [id, { id, email, name }]));
    for (const person of each.values()) await endDocuments?.(person);
  };

  /** Einmal nach dem Stichtag: die Anmeldungen von vorher. */
  const endOldDocuments = async () => {
    const duty = await readDuty(db);
    if (!duty || duty.documentsEnded || Date.parse(duty.from) > now()) return;
    await endAll(await withoutSecondStep());
    // Inzwischen kann jemand die Pflicht geändert haben.
    if ((await readDuty(db))?.from === duty.from)
      await saveDuty(db, { ...duty, documentsEnded: true });
  };

  return async (): Promise<void> => {
    if (!(await readDuty(db))) return;
    if (endDocuments) await endOldDocuments();
    const people = await clearOutdated();
    const duty = await readDuty(db);
    if (duty && Date.parse(duty.from) <= now()) await endAll(people);
  };
};
