/** The own status on a phone: an entry under "Mehr" opens a sheet, a submenu has no room there. */
import { CircleUser } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { MenuItem } from "@/components/ui/menu";
import { useMe } from "@/directory/queries";
import { presenceText, statusChoices } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { useOwnStatus, usePresence } from "./queries";
import { StatusForm } from "./status-form";

export const StatusItem = ({ onOpen }: { onOpen: () => void }) => {
  const presence = usePresence(useMe());
  // Not known, e.g. without a network: nothing to change either.
  if (!presence) return null;
  return (
    <MenuItem onSelect={onOpen}>
      <CircleUser size={16} /> {m.presence_own({ status: presenceText(presence, new Date()) })}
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
              onClick={() => void change(status.mode, until?.toISOString() ?? null)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </Dialog>
  );
};
