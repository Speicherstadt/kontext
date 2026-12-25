import type { LucideIcon } from "lucide-react";

/** Ein Treffer der Suche über alles, egal aus welchem Bereich. */
export type Hit = {
  /** Eindeutig über alle Gruppen. */
  id: string;
  title: string;
  /** Absender und Zeit, Firma, Ort: die zweite Zeile. */
  detail?: string;
  icon: LucideIcon;
  /** Zu markierende Wörter. */
  terms?: string[];
  /** Führt hin; fertig, wenn die Ansicht da ist. */
  open: () => Promise<void> | undefined;
  /** „Alle Treffer in …“: kein Treffer für sich, zählt nicht mit. */
  more?: boolean;
};

export type Group = { id: string; label: string; hits: Hit[] };

/** Was die Suche zu einem Text zeigt. */
export type Found = {
  groups: Group[];
  /** Es kommen noch Treffer. */
  searching: boolean;
  /** Bereiche, die nicht antworten. */
  unanswered: string[];
};
