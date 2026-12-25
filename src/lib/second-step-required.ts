/**
 * Woran die App erkennt, dass die Sitzung ab dem Stichtag gesperrt ist und zur Einrichtung führt: das
 * Kennzeichen in der Antwort des Servers (server/second-step-duty/middleware.ts), 403 oder, wenn sich der
 * Stichtag nicht lesen lässt, 503. Den Grund sagt dort die Seite /second-step.
 */
export const SECOND_STEP_REQUIRED = "second-step-required";

/** So lange vor dem Stichtag geht die App selbst zur Einrichtung; `flushDrafts` wartet höchstens zehn Sekunden. */
export const SETUP_LEAD_MS = 12_000;

/** Ob die Sitzung nach dem letzten bekannten Stand jetzt gesperrt wäre, wenn sie den Server erreichte. */
export const isLockedAt = (
  status: { from: string | null; locked: boolean; secondStep: string | null },
  now: number,
): boolean =>
  status.locked ||
  (!status.secondStep && status.from !== null && Date.parse(status.from) - SETUP_LEAD_MS <= now);

/** Ob eine Antwort das sagt; ihr Inhalt bleibt lesbar. */
export const asksSecondStep = async (response: Response): Promise<boolean> => {
  if (response.status !== 403 && response.status !== 503) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown } | null;
  return body?.code === SECOND_STEP_REQUIRED;
};
