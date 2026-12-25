/**
 * „Startseite anpassen“: Kacheln ein- und ausblenden und ordnen, mit den Pfeilen (Maus, Tastatur,
 * Finger) oder durch Ziehen am Desktop. Gilt sofort, auf diesem Gerät.
 */
import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import {
  NO_TILE_CHOICE,
  reorderTiles,
  type StartTile,
  showTile,
  sortedTiles,
} from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { DROP_LINE, useReorder } from "../mail/reorder";
import { tileChoice } from "./settings";

const TITLES: Record<StartTile, () => string> = {
  events: m.start_events,
  mails: m.notifications_mails,
  tasks: m.nav_tasks,
  assigned: m.start_assigned,
  calls: m.start_calls,
  chat: m.nav_chat,
};

export const CustomizeDialog = ({
  available,
  onClose,
}: {
  available: readonly StartTile[];
  onClose: () => void;
}) => {
  const choice = tileChoice.use();
  const reorder = useReorder();
  const list = useRef<HTMLUListElement>(null);
  const [moved, setMoved] = useState("");
  const tiles = sortedTiles(choice, available);

  const place = (order: string[], id: StartTile) => {
    tileChoice.set(reorderTiles(choice, order as StartTile[]));
    setMoved(
      m.start_moved({ tile: TITLES[id](), place: order.indexOf(id) + 1, count: order.length }),
    );
  };
  /** Am Rand ist der gedrückte Pfeil gesperrt und verlöre den Fokus; dann bekommt ihn der andere. */
  const keepFocus = (id: StartTile, pressed: "up" | "down") =>
    requestAnimationFrame(() => {
      const arrow = (way: string) =>
        list.current?.querySelector<HTMLButtonElement>(`[data-tile="${id}"] [data-way="${way}"]`);
      const same = arrow(pressed);
      (same?.disabled ? arrow(pressed === "up" ? "down" : "up") : same)?.focus();
    });

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.start_customize()}
      description={m.start_customize_hint()}
    >
      <ul ref={list} className="m-0 flex list-none flex-col p-0">
        {tiles.map((id) => {
          const title = TITLES[id]();
          const moves = reorder(id, tiles, (order) => place(order, id));
          return (
            <li
              key={id}
              data-tile={id}
              data-drop-side={moves?.drag.side}
              draggable
              {...moves?.drag.row}
              className={cn(DROP_LINE, "flex items-center gap-2 rounded-[10px] hover:bg-hover")}
            >
              <GripVertical
                size={16}
                aria-hidden="true"
                className="hidden shrink-0 cursor-grab text-muted pointer-fine:block"
              />
              <div className="min-w-0 flex-1 py-3 text-[14px]">
                <Switch
                  checked={!choice.hidden.includes(id)}
                  onChange={(shown) => tileChoice.set(showTile(choice, id, shown))}
                >
                  <span className="text-[14px]">{title}</span>
                </Switch>
              </div>
              {(["up", "down"] as const).map((way) => {
                const label = way === "up" ? m.start_move_up : m.start_move_down;
                const Icon = way === "up" ? ArrowUp : ArrowDown;
                return (
                  <Button
                    key={way}
                    data-way={way}
                    variant="ghost"
                    size="icon"
                    aria-label={label({ tile: title })}
                    disabled={!moves?.moves[way]}
                    onClick={() => {
                      moves?.moves[way]?.();
                      keepFocus(id, way);
                    }}
                  >
                    <Icon size={16} />
                  </Button>
                );
              })}
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
      <DialogActions
        leading={
          <Button
            disabled={choice.order.length + choice.hidden.length === 0}
            onClick={() => tileChoice.set(NO_TILE_CHOICE)}
          >
            <RotateCcw size={16} /> {m.start_reset()}
          </Button>
        }
      >
        <Button variant="primary" onClick={onClose}>
          {m.start_close()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
