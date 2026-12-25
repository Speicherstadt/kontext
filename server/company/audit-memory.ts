/** Ein Protokoll im Speicher, für die Tests der Routen. */
import { AUDIT_DEFAULT_DAYS, type NewAuditEntry } from "./audit-actions";
import type { AuditLog } from "./audit-log";

export const createMemoryAudit = () => {
  const entries: NewAuditEntry[] = [];
  const setup = { days: AUDIT_DEFAULT_DAYS };
  const log: AuditLog = {
    add: async (entry) => {
      entries.push(entry);
    },
    list: async () => ({
      entries: entries.map((entry, index) => ({ ...entry, id: index + 1, at: "2026-12-01" })),
      next: null,
    }),
    parties: async () => [],
    days: async () => setup.days,
    setDays: async (days) => {
      setup.days = days;
    },
    prune: async () => 0,
  };
  return { log, entries };
};
