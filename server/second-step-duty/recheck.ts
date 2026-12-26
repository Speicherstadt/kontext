/**
 * Der Vermerk sagt, womit sich jemand angemeldet hat, nicht, ob es diese zweite Stufe noch gibt: Ein Code
 * lässt sich ausschalten, ohne dass Stalwart eine Anmeldung beendet. Solange es die Pflicht gibt,
 * vergleicht der Server darum alle paar Minuten die Vermerke mit den Konten, mit einem Aufruf für alle,
 * und nimmt weg, was nicht mehr stimmt. Dazu endet am Stichtag, was in Dokumente (Schreibzeug) noch
 * angemeldet ist: Dokumente fragt Kontext nach der Anmeldung nicht mehr. Und er meldet eine neue zweite
 * Stufe, die nicht auf der Seite zum Einrichten entstand (setup-watch.ts), und neue App-Passwörter
 * (app-password-watch.ts). Für Mailprogramme, die sich
 * direkt bei Stalwart anmelden, läuft ab dem Stichtag das Hauptpasswort ab (expiry.ts).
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
import { oneByOne } from "../in-turn";
import { readDuty, saveDuty } from "../second-step-gate/policy";
import { type AppPasswordReport, createAppPasswordWatch } from "./app-password-watch";
import type { Expiry } from "./expiry";
import { createSetupWatch, METHODS_SET, type Report } from "./setup-watch";

export type RecheckDeps = {
  db: Db;
  listAccounts: () => Promise<StalwartAccount[]>;
  /** Ob ein fremdes Verzeichnis die Passwörter prüft. */
  externalDirectory: () => Promise<boolean>;
  /** Meldet eine Person in Dokumente überall ab; null ohne Dokumente. */
  endDocuments: ((person: Person) => Promise<void>) | null;
  /** Eine zweite Stufe ist dazugekommen (notice.ts). */
  report?: Report;
  /** Ein App-Passwort für Mailprogramme ist dazugekommen (notice.ts). */
  reportAppPassword?: AppPasswordReport;
  /** Der Ablauf des Hauptpassworts in Stalwart. */
  expiry?: Pick<Expiry, "adjust" | "releaseAll" | "withoutSecondStep">;
  now?: () => number;
};

/** So viele Sitzungen nennt eine Änderung (SQLite begrenzt die Werte je Anweisung). */
const PIECE = 500;

const personOf = { id: user.id, email: user.email, name: user.name };

/** Wer gerade ohne zweite Stufe angemeldet ist. */
const signedInWithout = (db: Db): Promise<Person[]> =>
  db
    .select(personOf)
    .from(stalwartGrant)
    .innerJoin(session, eq(session.id, stalwartGrant.sessionId))
    .innerJoin(user, eq(user.id, session.userId))
    .where(isNull(stalwartGrant.secondStep));

export const createSecondStepRecheck = (deps: RecheckDeps) => {
  const { db, listAccounts, externalDirectory, endDocuments, expiry, now = Date.now } = deps;
  const watch = createSetupWatch(db, deps.report ?? (async () => {}));
  const appPasswords = createAppPasswordWatch(db, deps.reportAppPassword ?? (async () => {}));
  const inForce = async () => {
    const duty = await readDuty(db);
    return duty !== null && Date.parse(duty.from) <= now();
  };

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
  const clearOutdated = async (
    accounts: StalwartAccount[],
    external: boolean,
    before: Date,
  ): Promise<Person[]> => {
    const has = new Map(
      accounts.map((account) => [
        account.emailAddress?.toLowerCase(),
        external ? [] : METHODS_SET[secondStepOf(account)],
      ]),
    );
    // Ein Konto, das nicht (mehr) so heißt, sagt nichts über die Anmeldung; ist es weg, gilt sie bei
    // Stalwart ohnehin nicht mehr.
    const outdated = (await marks(before)).filter(({ email, secondStep }) => {
      const known = has.get(email.toLowerCase());
      return known && secondStep && !known.some((method) => method === secondStep);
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

  const endAll = async (people: Person[]) => {
    const each = new Map(people.map(({ id, email, name }) => [id, { id, email, name }]));
    for (const person of each.values()) await endDocuments?.(person);
  };

  /** Einmal nach dem Stichtag: die Anmeldungen von vorher. */
  const endOldDocuments = async () => {
    const duty = await readDuty(db);
    if (!duty || duty.documentsEnded || Date.parse(duty.from) > now()) return;
    await endAll(await signedInWithout(db));
    // Inzwischen kann jemand die Pflicht geändert haben.
    if ((await readDuty(db))?.from === duty.from)
      await saveDuty(db, { ...duty, documentsEnded: true });
  };

  const run = async (): Promise<void> => {
    const duty = await readDuty(db);
    if (!duty) {
      await watch.forget();
      await appPasswords.forget();
      return expiry?.releaseAll();
    }
    if (endDocuments) await endOldDocuments();
    const before = new Date(now());
    const compare = watch.start();
    const [accounts, external] = await Promise.all([listAccounts(), externalDirectory()]);
    const compareMarks = async () => {
      const people = await clearOutdated(accounts, external, before);
      if (await inForce()) await endAll(people);
      await compare(accounts, await inForce());
    };
    const compareAppPasswords = async () => {
      const lacking = external ? undefined : await expiry?.withoutSecondStep();
      await appPasswords.compare(accounts, duty.from, lacking ?? (() => false));
    };
    // Scheitert das eine, gilt das andere trotzdem.
    const results = await Promise.allSettled([
      compareMarks(),
      compareAppPasswords(),
      inForce().then((on) => expiry?.adjust(accounts, on && !external, inForce)),
    ]);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  };

  // Takt und Anstoß können zusammenfallen; nebeneinander meldeten beide dasselbe.
  const inTurn = oneByOne();
  return Object.assign(() => inTurn(run), {
    /** Schon gemeldet: Die Seite zum Einrichten tut das selbst, sofort (routes.ts). */
    reported: watch.reported,
  });
};
