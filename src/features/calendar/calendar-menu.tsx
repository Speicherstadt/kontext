/**
 * The right-click menu of a calendar in the sidebar (ui/context-menu.tsx): show or hide it, and
 * what "Kalender verwalten" offers for it, under the same conditions (calendar-actions.tsx). The
 * rows "Fällige Aufgaben" and "Geburtstage" show or hide, and lead to where their entries are kept.
 */
import { Bell, Download, Link, Pencil, Share2, Trash2 } from "lucide-react";
import type { ReactElement } from "react";
import { ContextMenu } from "@/components/ui/context-menu";
import { MenuCheckboxItem, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { m } from "@/paraglide/messages";
import type { CalendarActions } from "./calendar-actions";

type Shown = { shown: boolean; onShown: (shown: boolean) => void; color: string };

/**
 * The menu lies over its row: a dot in the calendar's colour says which one it is for, in the
 * place the other entries have their icon.
 */
const ShowItem = ({ shown, onShown, color }: Shown) => (
  <MenuCheckboxItem checked={shown} onCheckedChange={onShown}>
    <span className="flex size-4 items-center justify-center">
      <span data-color-dot className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
    </span>
    {m.calendar_menu_show()}
  </MenuCheckboxItem>
);

/** The entries for one calendar, rendered while the menu is open. */
const CalendarItems = ({ actions, ...shown }: Shown & { actions: CalendarActions }) => {
  const { can, open } = actions;
  return (
    <>
      <ShowItem {...shown} />
      <MenuSeparator />
      {can.edit ? (
        <MenuItem onSelect={() => open("edit")}>
          <Pencil size={16} /> {m.calendar_edit()}
        </MenuItem>
      ) : null}
      {can.share ? (
        <MenuItem onSelect={() => open("share")}>
          <Share2 size={16} /> {m.calendar_share()}
        </MenuItem>
      ) : null}
      {can.link ? (
        <MenuItem onSelect={() => open("link")}>
          <Link size={16} /> {m.calendar_link()}
        </MenuItem>
      ) : null}
      {can.reminder ? (
        <MenuItem onSelect={() => open("reminder")}>
          <Bell size={16} /> {m.calendar_default_reminder()}
        </MenuItem>
      ) : null}
      <MenuItem disabled={actions.exporting} onSelect={actions.exportIcs}>
        <Download size={16} /> {m.calendar_export()}
      </MenuItem>
      {can.remove ? (
        <>
          <MenuSeparator />
          <MenuItem onSelect={actions.remove} className="text-danger">
            <Trash2 size={16} /> {m.calendar_delete()}
          </MenuItem>
        </>
      ) : null}
    </>
  );
};

/** A calendar's row with its menu. */
export const CalendarMenu = ({
  name,
  actions,
  children,
  ...shown
}: Shown & { name: string; actions: CalendarActions; children: ReactElement }) => (
  <ContextMenu
    label={m.calendar_menu({ name })}
    menu={<CalendarItems actions={actions} {...shown} />}
  >
    {children}
  </ContextMenu>
);

/** A row of the app's own (tasks, birthdays): show or hide it, and `link` to what it shows. */
export const ShowMenu = ({
  name,
  link,
  children,
  ...shown
}: Shown & { name: string; link: ReactElement; children: ReactElement }) => (
  <ContextMenu
    label={m.calendar_menu({ name })}
    menu={
      <>
        <ShowItem {...shown} />
        <MenuSeparator />
        <MenuItem asChild>{link}</MenuItem>
      </>
    }
  >
    {children}
  </ContextMenu>
);
