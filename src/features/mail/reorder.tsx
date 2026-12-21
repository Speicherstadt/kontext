/**
 * Ordner und Postfächer in der linken Spalte umsortieren: „Nach oben“ und „Nach unten“ in ihrem
 * Menü, am Desktop auch durch Ziehen an die neue Stelle. Umsortiert wird nur unter Geschwistern;
 * in einen anderen Ordner kommt einer über „Verschieben“.
 */
import { ArrowDown, ArrowUp } from "lucide-react";
import { type DragEvent, type HTMLAttributes, useState } from "react";
import { MenuItem } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { placeBeside, type Side, sameOrder, step } from "@/lib/reorder";
import { m } from "@/paraglide/messages";

/** Ein eigener Typ, damit die Ablage für Mails (mail-drag.ts) nicht darauf anspricht. */
const TYPE = "application/x-kontext-order";

export type Reorder = {
  /** Fehlt am oberen Rand. */
  up?: () => void;
  /** Fehlt am unteren Rand. */
  down?: () => void;
  /** Für die Zeile: lässt sie ziehen und zeigt beim Ziehen, wo der Eintrag landet. */
  row: HTMLAttributes<HTMLElement> & { "data-drop-side"?: Side };
};

/** Die Linie an der Kante, an der ein gezogener Eintrag landet; für die Zeile mit `row`. */
export const DROP_LINE = cn(
  "data-[drop-side=after]:shadow-[0_2px_0_0_var(--accent)]",
  "data-[drop-side=before]:shadow-[0_-2px_0_0_var(--accent)]",
);

/** Die obere oder untere Hälfte der Zeile unter dem Mauszeiger. */
const sideOf = (event: DragEvent): Side => {
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientY < box.top + box.height / 2 ? "before" : "after";
};

/**
 * Macht aus einem Eintrag und seinen Geschwistern, was Menü und Zeile brauchen; ohne Geschwister
 * nichts. Einmal je Baum oder Liste aufrufen: Was gezogen wird, gilt nur darin.
 */
export const useReorder = () => {
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; side: Side } | null>(null);
  const end = () => {
    setDragged(null);
    setOver(null);
  };
  return (id: string, ids: string[], onOrder: (ids: string[]) => void): Reorder | undefined => {
    if (ids.length < 2) return undefined;
    const up = step(ids, id, -1);
    const down = step(ids, id, 1);
    const orderFor = (event: DragEvent) => {
      if (dragged === null || !ids.includes(dragged)) return undefined;
      const next = placeBeside(ids, dragged, id, sideOf(event));
      return sameOrder(next, ids) ? undefined : next;
    };
    return {
      up: up && (() => onOrder(up)),
      down: down && (() => onOrder(down)),
      row: {
        "data-drop-side": over?.id === id ? over.side : undefined,
        onDragStart: (event) => {
          event.dataTransfer.setData(TYPE, id);
          event.dataTransfer.effectAllowed = "move";
          setDragged(id);
        },
        onDragEnd: end,
        onDragOver: (event) => {
          if (!orderFor(event)) {
            setOver(null);
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setOver({ id, side: sideOf(event) });
        },
        onDragLeave: () => setOver((current) => (current?.id === id ? null : current)),
        onDrop: (event) => {
          const next = orderFor(event);
          end();
          if (!next) return;
          event.preventDefault();
          onOrder(next);
        },
      },
    };
  };
};

/** Die beiden Einträge im Menü; am Rand ist der eine gesperrt. */
export const ReorderItems = ({ up, down }: Pick<Reorder, "up" | "down">) => (
  <>
    <MenuItem disabled={!up} onSelect={up}>
      <ArrowUp size={16} /> {m.rules_up()}
    </MenuItem>
    <MenuItem disabled={!down} onSelect={down}>
      <ArrowDown size={16} /> {m.rules_down()}
    </MenuItem>
  </>
);
