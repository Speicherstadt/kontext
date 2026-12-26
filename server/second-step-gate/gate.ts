/**
 * Die Sperre ab dem Stichtag, für alles an einer Stelle entschieden: Eine Sitzung ohne Vermerk der
 * zweiten Stufe (`stalwart_grant.second_step`) ist gesperrt. Sie wirkt an zwei Engpässen:
 *
 * - Anfragen mit dem Cookie der Sitzung: middleware.ts, vor allen Routen.
 * - Der Zugang zu Stalwart: `withSecondStep`. Ohne ihn erreichen auch Agenten, App-Passwörter und das,
 *   was der Server von sich aus tut (Mitteilungen, Wiedervorlagen, Regeln), nichts.
 *
 * Alles aus Kontexts Datenbank, ohne Stalwart zu fragen. Ist sie nicht lesbar, wirft `locked`, und wer
 * fragt, lässt niemanden durch.
 */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Grants } from "../auth";
import type { Db } from "../db";
import { stalwartGrant } from "../db/schema";
import type { SecondStep } from "../second-step";
import { readDuty } from "./policy";

export type SecondStepGate = {
  /** Ob der Stichtag erreicht ist. */
  inForce: () => Promise<boolean>;
  /** Ob diese Sitzung jetzt gesperrt ist. */
  locked: (sessionId: string) => Promise<boolean>;
  /**
   * Ob diese Sitzung nur noch zur Einrichtung taugt: gesperrt, und ihr Zugang zu Stalwart ist noch da.
   * `locked` gilt auch ohne Zugang; dann ist sie zu Ende, und die Person meldet sich neu an.
   */
  awaitsSetup: (sessionId: string) => Promise<boolean>;
  /** Ob eine Anmeldung mit dieser zweiten Stufe jetzt gesperrt wäre. */
  wouldLock: (secondStep: SecondStep | null) => Promise<boolean>;
  /** Von diesen Zeilen die, deren Sitzung nicht gesperrt ist. */
  open: <Row extends { sessionId: string }>(rows: Row[]) => Promise<Row[]>;
};

export const createSecondStepGate = (db: Db, now: () => number = Date.now): SecondStepGate => {
  const inForce = async () => {
    const duty = await readDuty(db);
    return duty !== null && Date.parse(duty.from) <= now();
  };
  const proven = async (ids: string[]): Promise<Set<string>> => {
    const rows = await db
      .select({ sessionId: stalwartGrant.sessionId })
      .from(stalwartGrant)
      .where(and(inArray(stalwartGrant.sessionId, ids), isNotNull(stalwartGrant.secondStep)));
    return new Set(rows.map(({ sessionId }) => sessionId));
  };
  return {
    inForce,
    locked: async (sessionId) => (await inForce()) && !(await proven([sessionId])).has(sessionId),
    awaitsSetup: async (sessionId) => {
      if (!(await inForce())) return false;
      const [row] = await db
        .select({ secondStep: stalwartGrant.secondStep })
        .from(stalwartGrant)
        .where(eq(stalwartGrant.sessionId, sessionId));
      return row?.secondStep === null;
    },
    wouldLock: async (secondStep) => !secondStep && (await inForce()),
    open: async (rows) => {
      if (!(await inForce()) || !rows.length) return rows;
      const found = await proven(rows.map(({ sessionId }) => sessionId));
      return rows.filter(({ sessionId }) => found.has(sessionId));
    },
  };
};

/**
 * Der Zugang zu Stalwart hinter der Sperre: Ohne zweite Stufe gibt es keinen, wie nach dem Ende der
 * Anmeldung. Nur das Einrichten (routes.ts) fragt `setupToken`.
 */
export const withSecondStep = <G extends Pick<Grants, "accessToken">>(
  grants: G,
  gate: Pick<SecondStepGate, "locked">,
) => ({
  ...grants,
  accessToken: async (sessionId: string): Promise<string | null> =>
    (await gate.locked(sessionId)) ? null : grants.accessToken(sessionId),
  setupToken: grants.accessToken,
});
