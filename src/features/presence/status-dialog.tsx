/** The own status on a phone: an entry under "Mehr" opens a sheet, a submenu has no room there. */
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { MenuItem } from "@/components/ui/menu";
import { useMe } from "@/directory/queries";
import { presenceText, statusChoices } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { PresenceSign } from "./presence-badge";
import { useOwnStatus, usePresence } from "./queries";
import { StatusForm } from "./status-form";

export const StatusItem = ({ onOpen }: { onOpen: () => void }) => {
  const presence = usePresence(useMe());
  // Not known, e.g. without a network: nothing to change either.
  if (!presence) return null;
  return (
    <MenuItem
      onSelect={onOpen}
      // With an end it is long: on a narrow phone it goes on in a second line.
      className="h-auto min-h-9 py-2 pointer-coarse:h-auto pointer-coarse:min-h-11"
    >
      <span aria-hidden="true" className="size-4 shrink-0">
        <PresenceSign presence={presence} />
      </span>{" "}
      {m.presence_own({ status: presenceText(presence, new Date()) })}
    </MenuItem>
  );
};

export const StatusDialog = ({
  open,
  onOpenChange,
  opener,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gets the focus back: the menu entry is gone by then. */
  opener: RefObject<HTMLElement | null>;
}) => {
  const { status, change } = useOwnStatus();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.presence()}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        opener.current?.focus();
      }}
    >
      <StatusForm />
      {status.mode === "available" ? null : (
        <div className="flex flex-wrap gap-2">
          {statusChoices(new Date()).map(({ label, until }) => (
            <Button
              key={label}
              size="sm"
              // Only what has no end is the same a moment later; an end stands in the field above.
              aria-pressed={!until && !status.until}
              className={!until && !status.until ? "bg-subtle" : undefined}
              onClick={() => {
                void change(status.mode, until?.toISOString() ?? null);
                onOpenChange(false);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </Dialog>
  );
};
