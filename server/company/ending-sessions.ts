/**
 * Änderungen, nach denen sich eine Person neu anmelden muss: sperren, Austritt, löschen, neues
 * Passwort, zweite Stufe zurückgesetzt.
 */
import type { Result } from "./accounts";
import type { CompanyDeps } from "./context";

/** So lange wartet eine Änderung auf Stalwart, bevor die Sitzungen schon einmal enden. */
export const ANSWER_MS = 30_000;

/**
 * Führt `write` aus und beendet danach immer die Sitzungen: Auch ohne Zusage kann Stalwart die
 * Änderung ausgeführt haben, und im schlimmsten Fall meldet sich jemand neu an. Steht die Antwort
 * lange aus, enden sie vorher schon einmal. Was Stalwart meldet, geht einem Fehler dabei vor.
 */
export const createEndingSessions =
  (endSessions: CompanyDeps["endSessions"]) =>
  async (email: string, write: () => Promise<Result<null>>): Promise<Result<null>> => {
    const end = () =>
      endSessions(email).then(
        () => null,
        (error: Error) => {
          console.warn(`Sitzungen von ${email}: ${error.message}`);
          return error;
        },
      );
    const early = setTimeout(() => void end(), ANSWER_MS);
    const [written] = await Promise.allSettled([write()]);
    clearTimeout(early);
    const failed = await end();
    if (written.status === "rejected") throw written.reason;
    if (written.value.ok && failed) throw failed;
    return written.value;
  };
