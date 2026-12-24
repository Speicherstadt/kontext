/**
 * Bringt geplante Mails nach dem Versand nach „Gesendet“, auch wenn niemand Kontext offen hat: jede
 * Minute, mit der Anmeldung der Person, die geplant hat, sonst mit der eines anderen Mitglieds.
 */
import type { UserJmap } from "../external/user-jmap";
import type { SnoozeStore } from "../snooze/store";
import { type Release, release, type ScheduledMail } from "./scheduled";
import type { ScheduledStore } from "./store";

type Due = ScheduledMail & { userId: string };

export const createScheduledMover = ({
  store,
  sessionsFor,
  jmapFor,
  now = () => new Date(),
}: {
  store: Pick<ScheduledStore, "due" | "remove">;
  sessionsFor: SnoozeStore["sessionsFor"];
  jmapFor: (sessionId: string) => Promise<Pick<UserJmap, "call"> | null>;
  now?: () => Date;
}) => {
  const tryAs = async (sessionId: string, mail: Due): Promise<Release> => {
    const jmap = await jmapFor(sessionId).catch(() => null);
    return jmap ? release(jmap.call, mail, now()) : "denied";
  };

  /**
   * `denied` gilt für das ganze Konto (nur Mitglieder sehen den Versand): Jede Anmeldung wird je
   * Durchgang nur einmal abgewiesen, sonst hielten viele Mails eines Kontos alle anderen auf.
   */
  const moveOne = async (mail: Due, refused: Set<string>) => {
    for (const { sessionId } of await sessionsFor(mail.userId)) {
      const key = `${sessionId}/${mail.accountId}`;
      if (refused.has(key)) continue;
      const result = await tryAs(sessionId, mail);
      if (result === "denied") refused.add(key);
      if (result === "done") await store.remove(mail);
      if (result !== "denied") return;
    }
    // Niemand angemeldet, der den Versand sieht: Sie bleibt fällig bis zum nächsten Mal.
  };

  // let: Sperre über die Takte hinweg, ein Durchgang, der noch läuft, lässt den nächsten aus
  let running = false;
  return {
    /** Alles, dessen Sendezeit vorbei ist; ein Takt, der noch arbeitet, lässt den nächsten aus. */
    tick: async () => {
      if (running) return;
      running = true;
      try {
        const refused = new Set<string>();
        for (const mail of await store.due(now())) {
          await moveOne(mail, refused).catch((error: Error) =>
            console.warn(`Geplante Mail ${mail.emailId}: ${error.message}`),
          );
        }
      } finally {
        running = false;
      }
    },
  };
};
