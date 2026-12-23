/**
 * Ordner und Postfächer in der linken Spalte umsortieren: „Nach oben“ und „Nach unten“ in ihrem
 * Menü, am Desktop auch durch Ziehen. Ein Ordner lässt sich auch in einen anderen oder auf eine
 * andere Ebene ziehen (lib/folder-drop.ts); ohne Maus geht das über „Verschieben“.
 */
import { ArrowDown, ArrowUp } from "lucide-react";
import { type DragEvent, type HTMLAttributes, useState } from "react";
import { MenuItem } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import type { Spot } from "@/lib/folder-drop";
import { placeBeside, type Side, sameOrder, step } from "@/lib/reorder";
import { m } from "@/paraglide/messages";

/** Ein eigener Typ, damit die Ablage für Mails (mail-drag.ts) nicht darauf anspricht. */
const TYPE = "application/x-kontext-order";

/** Einen Platz weiter; am Rand der Liste fehlt der Schritt. */
export type Moves = { up?: () => void; down?: () => void };

export type DragRow = {
  /** Für die Zeile: lässt sie ziehen und nimmt andere an. */
  row: HTMLAttributes<HTMLElement> & { "data-drop-into"?: "" };
  /**
   * Die Kante, an der ein gezogener Eintrag landet; für das Element um die Zeile und alles
   * Aufgeklappte darunter, mit `DROP_LINE`: Dahinter heißt hinter den Unterordnern.
   */
  side: Side | undefined;
};

/** Die Linie an der Kante `data-drop-side`; `--drop-indent` rückt sie auf die Ebene ein. */
export const DROP_LINE = cn(
  "relative data-[drop-side]:before:pointer-events-none data-[drop-side]:before:absolute data-[drop-side]:before:right-0 data-[drop-side]:before:left-(--drop-indent,0px) data-[drop-side]:before:z-10 data-[drop-side]:before:h-0.5 data-[drop-side]:before:bg-accent",
  "data-[drop-side=after]:before:-bottom-0.5 data-[drop-side=before]:before:-top-0.5",
);

/**
 * Der Rahmen um eine Zeile, in die ein Ordner kommt, wie beim Ablegen einer Mail (navClass); liegt
 * über der Zeile darunter, die ihn sonst anschneidet.
 */
export const DROP_INTO =
  "data-[drop-into]:relative data-[drop-into]:z-10 data-[drop-into]:rounded-lg data-[drop-into]:bg-hover data-[drop-into]:ring-1 data-[drop-into]:ring-accent";

/** Wo auf der Zeile die Maus ist: am Rand davor oder dahinter, in der Mitte hinein, wenn das geht. */
const spotOf = (event: DragEvent, takesInto: boolean): Spot => {
  const box = event.currentTarget.getBoundingClientRect();
  const at = (event.clientY - box.top) / box.height;
  if (takesInto && at >= 0.25 && at <= 0.75) return "into";
  return at < 0.5 ? "before" : "after";
};

/**
 * Zeilen, die sich aufeinander ziehen lassen. `drop` sagt für einen gezogenen Eintrag und eine
 * Stelle, was dort geschähe, oder undefined. Einmal je Baum oder Liste aufrufen: Was gezogen wird,
 * gilt nur darin.
 */
export const useDragRows = () => {
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; spot: Spot } | null>(null);
  const end = () => {
    setDragged(null);
    setOver(null);
  };
  return (
    id: string,
    drop: (dragged: string, spot: Spot) => (() => void) | undefined,
    canDrag = true,
  ): DragRow => {
    const landing = (event: DragEvent) => {
      if (dragged === null) return undefined;
      const spot = spotOf(event, drop(dragged, "into") !== undefined);
      const act = drop(dragged, spot);
      return act && { spot, act };
    };
    const spot = over?.id === id ? over.spot : undefined;
    return {
      side: spot === "into" ? undefined : spot,
      row: {
        "data-drop-into": spot === "into" ? "" : undefined,
        onDragStart: (event) => {
          // Einen Link zieht der Browser sonst von sich aus.
          if (!canDrag) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.setData(TYPE, id);
          event.dataTransfer.effectAllowed = "move";
          setDragged(id);
        },
        onDragEnd: end,
        onDragOver: (event) => {
          const found = landing(event);
          setOver(found ? { id, spot: found.spot } : null);
          if (!found) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        },
        onDragLeave: (event) => {
          // Auch der Wechsel vom Symbol zum Text meldet sich hier: Die Maus ist noch auf der Zeile.
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setOver((current) => (current?.id === id ? null : current));
        },
        onDrop: (event) => {
          const found = landing(event);
          end();
          if (!found) return;
          event.preventDefault();
          found.act();
        },
      },
    };
  };
};

/** „Nach oben“ und „Nach unten“ für einen Eintrag; ohne Geschwister nichts. */
export const movesIn = (
  id: string,
  ids: string[],
  onOrder: (ids: string[]) => void,
): Moves | undefined => {
  if (ids.length < 2) return undefined;
  const up = step(ids, id, -1);
  const down = step(ids, id, 1);
  return { up: up && (() => onOrder(up)), down: down && (() => onOrder(down)) };
};

/** Eine flache Liste umsortieren, über das Menü und durch Ziehen; ohne Geschwister nichts. */
export const useReorder = () => {
  const dragRow = useDragRows();
  return (id: string, ids: string[], onOrder: (ids: string[]) => void) => {
    const moves = movesIn(id, ids, onOrder);
    if (!moves) return undefined;
    const drag = dragRow(id, (dragged, spot) => {
      if (spot === "into" || !ids.includes(dragged)) return undefined;
      const next = placeBeside(ids, dragged, id, spot);
      return sameOrder(next, ids) ? undefined : () => onOrder(next);
    });
    return { moves, drag };
  };
};

export type Reorder = NonNullable<ReturnType<ReturnType<typeof useReorder>>>;

/** Die beiden Einträge im Menü; am Rand ist der eine gesperrt. */
export const ReorderItems = ({ up, down }: Moves) => (
  <>
    <MenuItem disabled={!up} onSelect={up}>
      <ArrowUp size={16} /> {m.rules_up()}
    </MenuItem>
    <MenuItem disabled={!down} onSelect={down}>
      <ArrowDown size={16} /> {m.rules_down()}
    </MenuItem>
  </>
);
