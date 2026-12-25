/**
 * Was der Browser zum Konto aufhebt und mit dem Abmelden geht. Reine Einstellungen des Geräts
 * (Aussehen, Sprache, Sortierung, ausgeblendete „Geburtstage“ und „Aufgaben“) bleiben. Den Cache
 * für geholte Dateien leert die Antwort des Servers auf das Abmelden (server/wiring/sign-in.ts).
 */
import { endPush } from "@/pwa/push";
import { SHARE_CACHE } from "@/pwa/share-cache";
import { deviceCopy } from "./device-copy";

/** Einträge im localStorage, die Mails, Kontakte, Termine oder Postfächer des Kontos nennen. */
const ACCOUNT_KEYS = [
  "kontext.recentSearches",
  "kontext.contactsIgnored",
  "kontext.notifications.seen",
  "kontext.mail.sidebar.toggled",
] as const;

type Forget = {
  /** Ob das Abmelden noch gilt; danach gehören die Mitteilungen einer neuen Anmeldung. */
  applies?: () => boolean;
  keepShared?: boolean;
};

export const forgetAccountData = async ({
  applies = () => true,
  keepShared = false,
}: Forget = {}): Promise<void> => {
  try {
    for (const key of ACCOUNT_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Ohne Speicher ist auch nichts gespeichert.
  }
  await Promise.allSettled([
    // Prüft selbst, ob die Sitzung noch gilt; die Kopie einer neuen Anmeldung bleibt.
    deviceCopy.tidy(),
    endPush(applies),
    "caches" in globalThis && !keepShared ? caches.delete(SHARE_CACHE) : undefined,
  ]);
};
