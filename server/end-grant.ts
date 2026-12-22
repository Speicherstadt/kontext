import type { Grants } from "./auth";
import { REVOKE_TIMEOUT_MS } from "./stalwart";
import { within } from "./within";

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
