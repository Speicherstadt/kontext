/**
 * Popover der App (Glocke, Reaktionen, Farbwahl) auf Radix, nicht modal.
 */
import * as Popover from "@radix-ui/react-popover";
import type { ComponentProps } from "react";

export const PopoverRoot = Popover.Root;
export const PopoverTrigger = Popover.Trigger;
export const PopoverClose = Popover.Close;

/** Der Inhalt, über einem Portal. */
export const PopoverContent = (props: ComponentProps<typeof Popover.Content>) => (
  <Popover.Portal>
    <Popover.Content {...props} />
  </Popover.Portal>
);
