/**
 * Woran die App erkennt, dass die Sitzung ab dem Stichtag gesperrt ist und zur Einrichtung führt: das
 * Kennzeichen in der Antwort des Servers (server/second-step-duty/middleware.ts), 403 oder, wenn sich der
 * Stichtag nicht lesen lässt, 503. Den Grund sagt dort die Seite /second-step.
 */
export const SECOND_STEP_REQUIRED = "second-step-required";

/** Ob eine Antwort das sagt; ihr Inhalt bleibt lesbar. */
export const asksSecondStep = async (response: Response): Promise<boolean> => {
  if (response.status !== 403 && response.status !== 503) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown } | null;
  return body?.code === SECOND_STEP_REQUIRED;
};
