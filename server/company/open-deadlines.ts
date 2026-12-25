/**
 * „An offene Mails erinnern“ je gemeinsamem Postfach (src/lib/open-deadline.ts). Alle Angemeldeten
 * lesen es, denn ihre Liste zeigt danach die überfälligen Mails; nur die Firmenverwaltung ändert
 * es, mit dem Postfach (mailboxes.ts).
 */
import { z } from "zod";
import { OPEN_DEADLINES, type OpenDeadlines } from "../../src/lib/open-deadline";
import type { CompanyDeps } from "./context";

export const openDeadlineSchema = z.literal(OPEN_DEADLINES);

/** Für alle Angemeldeten; ohne Sitzung null. */
export const readOpenDeadlines =
  ({ currentEmail, settings }: Pick<CompanyDeps, "currentEmail" | "settings">) =>
  async (request: Request): Promise<{ deadlines: OpenDeadlines } | null> =>
    (await currentEmail(request)) ? { deadlines: await settings.openDeadlines() } : null;
