/** Womit Kontext auf diesem Gerät öffnet (Einstellungen → Darstellung). */
import { storedChoice } from "@/lib/stored-choice";

export const OPEN_WITH = ["/start", "/mail"] as const;

/** Gelesen erst beim Öffnen (routes/_app/index.tsx), damit ein Wechsel ohne Neuladen gilt. */
export const openWith = storedChoice("kontext.openwith", OPEN_WITH, "/start");
