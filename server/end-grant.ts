import type { Grants } from "./auth";
import { within } from "./within";

/** So lange wartet das Ende einer Sitzung auf Stalwart oder den Anmeldedienst der Firma. */
export const REVOKE_TIMEOUT_MS = 10_000;

/**
 * Beendet den Token einer Sitzung bei Stalwart, solange seine Zeile noch da ist: Sie geht mit der
 * Sitzung. Scheitert das oder dauert es zu lange, endet die Sitzung trotzdem.
 */
export const endGrant = (
  grants: Pick<Grants, "end">,
  sessionId: string,
  timeoutMs = REVOKE_TIMEOUT_MS,
): Promise<void> =>
  within(grants.end(sessionId), timeoutMs, "Stalwart antwortet nicht.").catch((error: Error) =>
    console.warn(`Token einer beendeten Sitzung: ${error.message}`),
  );
