/** Nur für Tests: der gewählte Status und die Handys im Speicher, genug für den Dienst. */
import type { PersonStatus } from "../model/presence";
import type { PresenceStore } from "./store";

export const createMemoryPresenceStore = (onMobile: string[] = []): PresenceStore => {
  const statuses = new Map<string, PersonStatus>();
  return {
    statuses: async () => [...statuses.values()],
    setStatus: async (status) => {
      if (status.mode === "available") statuses.delete(status.memberId);
      else statuses.set(status.memberId, status);
    },
    onMobile: async () => [...onMobile],
  };
};
