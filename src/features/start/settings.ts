/** Was die Startseite je Gerät behält: die Kacheln, ihre Größe und den letzten Besuch. */
import { useEffect, useState } from "react";
import { NO_TILE_CHOICE, parseTileChoice, parseTileRows, type TileRows } from "@/lib/start-tiles";
import { storedValue } from "@/lib/stored-value";

export const tileChoice = storedValue("kontext.start.tiles", {
  parse: parseTileChoice,
  format: (choice) => (choice === NO_TILE_CHOICE ? null : JSON.stringify(choice)),
});

/** Wie viele Zeilen jede Kachel hier zuletzt hatte (lib/start-tiles.ts). */
export const tileRows = storedValue("kontext.start.rows", {
  parse: parseTileRows,
  format: (rows: TileRows) => JSON.stringify(rows),
});

/** Merkt sich die Größe der Kacheln für das nächste Laden, sobald alle geladen sind. */
export const useKeepRows = (rows: TileRows, loaded: boolean) => {
  const raw = JSON.stringify(rows);
  useEffect(() => {
    if (loaded && raw !== JSON.stringify(tileRows.get())) tileRows.set(JSON.parse(raw));
  }, [raw, loaded]);
};

const VISIT_KEY = "kontext.start.visit";

/** Mit der Person dabei: Wer sich danach hier anmeldet, war noch nicht da. */
const readVisit = (user: string): number => {
  try {
    const [who, at] = (window.localStorage.getItem(VISIT_KEY) ?? "").split(" ");
    return who === user ? Number(at) || 0 : 0;
  } catch {
    return 0;
  }
};

const keepVisit = (user: string) => {
  try {
    window.localStorage.setItem(VISIT_KEY, `${user} ${Date.now()}`);
  } catch {
    // Ohne Speicher gibt es keine Angabe zum letzten Besuch.
  }
};

/**
 * Wann diese Person die Startseite hier zuletzt verlassen hat (ms), 0 beim ersten Mal. Bleibt
 * gleich, solange die Seite zu sehen ist; ein Besuch endet mit einem anderen Bereich, einem anderen
 * Tab oder dem Schließen.
 */
export const useLastVisit = (user: string): number => {
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    // Wer angemeldet ist, steht oft erst nach der Seite fest.
    if (!user) return;
    setVisit(readVisit(user));
    const onChange = () => {
      if (document.visibilityState === "hidden") keepVisit(user);
      else setVisit(readVisit(user));
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      // Verdeckt endete der Besuch schon; die Abmeldung nach Inaktivität ist kein neuer.
      if (document.visibilityState !== "hidden") keepVisit(user);
    };
  }, [user]);
  return visit;
};
