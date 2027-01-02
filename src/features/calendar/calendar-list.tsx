/**
 * The calendars the user can see, each with a box to show or hide it: in the sidebar, and in the
 * "Kalender verwalten" dialog with renaming, recolouring, sharing, deleting and creating own
 * calendars, adding the public holidays, taking appointments over from an .ics file and saving a
 * calendar as one. The actions on one calendar are in calendar-actions.tsx, for the buttons here
 * and for its menu on right-click in the sidebar (calendar-menu.tsx).
 */
import { Bell, Download, Link, Pencil, Settings2, Share2, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { StateSelect } from "@/components/state-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useErrorToast } from "@/components/use-error-toast";
import { useColleagues, usePrincipals } from "@/directory/queries";
import { principalName } from "@/jmap/principals";
import type { State } from "@/lib/holidays";
import { everyoneAccess, sharedWith } from "@/lib/sharing";
import { m } from "@/paraglide/messages";
import { BirthdaysToggle } from "./birthdays";
import { type CalendarActions, CalendarDialogs, useCalendarActions } from "./calendar-actions";
import { useIsPublished } from "./calendar-links-queries";
import { CalendarMenu } from "./calendar-menu";
import { useAddHolidays } from "./holiday-queries";
import { IcsImport } from "./ics-import";
import { useCalendarMutations } from "./mutations";
import { type CalendarRef, useCalendarRefs, useSetCalendarVisible } from "./queries";
import { Subscriptions } from "./subscriptions";
import { TasksToggle } from "./task-chip";

/** Sidebar: show/hide, plus the button to manage; a right-click on a row opens its menu. */
export const CalendarList = ({ onManage }: { onManage: () => void }) => {
  const { calendars } = useCalendarRefs();
  if (calendars.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center">
        <span className="flex-1 text-[12px] font-medium text-muted">
          {m.calendar_my_calendars()}
        </span>
        <Tooltip label={m.calendar_manage()}>
          <button
            type="button"
            aria-label={m.calendar_manage()}
            onClick={onManage}
            className="tap-area flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
          >
            <Settings2 size={16} />
          </button>
        </Tooltip>
      </div>
      <Rows calendars={calendars.filter((c) => c.isPersonal)} />
      <TasksToggle menu />
      <BirthdaysToggle menu />
      {calendars.some((c) => !c.isPersonal) ? (
        <>
          <span className="text-[12px] font-medium text-muted">{m.calendar_shared()}</span>
          <Rows calendars={calendars.filter((c) => !c.isPersonal)} />
        </>
      ) : null}
    </div>
  );
};

const Rows = ({ calendars, manage = false }: { calendars: CalendarRef[]; manage?: boolean }) => (
  <ul className="m-0 flex list-none flex-col gap-1 p-0">
    {calendars.map((calendar) => (
      <Row key={calendar.key} calendar={calendar} manage={manage} />
    ))}
  </ul>
);

const Row = ({ calendar, manage }: { calendar: CalendarRef; manage: boolean }) => {
  const setVisible = useSetCalendarVisible();
  const actions = useCalendarActions(calendar);
  // The box follows the click at once; the server's answer arrives a moment later.
  const [visible, setShown] = useState(calendar.visible);
  useEffect(() => setShown(calendar.visible), [calendar.visible]);
  const show = (shown: boolean) => {
    setShown(shown);
    setVisible.mutate({ calendar, visible: shown });
  };
  const line = (
    // Am Handy brechen viele Knöpfe unter den Namen um: Daneben bliebe ihm kein Platz.
    <li className="flex min-h-8 pointer-coarse:min-h-11 items-center gap-x-2.5 max-md:flex-wrap">
      <label className="flex pointer-coarse:min-h-11 min-w-0 flex-1 items-center gap-2.5 max-md:min-w-[55%]">
        <Checkbox
          checked={visible}
          aria-label={m.calendar_show({ name: calendar.name })}
          onChange={(e) => show(e.target.checked)}
          color={calendar.color}
        />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate">{calendar.name}</span>
          {!calendar.isPersonal ? (
            <span className="truncate text-[12px] text-muted">
              {calendar.name === calendar.owner ? "" : `${calendar.owner} · `}
              {calendar.mayWrite ? m.sharing_may_edit() : m.sharing_read_only()}
            </span>
          ) : manage ? (
            <SharedWith calendar={calendar} />
          ) : null}
        </span>
      </label>
      {manage ? <ManageButtons name={calendar.name} actions={actions} /> : null}
      <CalendarDialogs calendar={calendar} dialog={actions.dialog} onClose={actions.close} />
    </li>
  );
  if (manage) return line;
  return (
    <CalendarMenu
      name={calendar.name}
      actions={actions}
      shown={visible}
      onShown={show}
      color={calendar.color}
    >
      {line}
    </CalendarMenu>
  );
};

/** In Kalender verwalten: the calendar's actions as buttons, as its menu in the sidebar has them. */
const ManageButtons = ({ name, actions }: { name: string; actions: CalendarActions }) => {
  const { can, open } = actions;
  const exportLabel = `${m.calendar_export()}: ${name}`;
  return (
    <div className="ml-auto flex items-center gap-2.5 max-md:pb-2">
      <Button
        variant="ghost"
        size="iconSm"
        onClick={actions.exportIcs}
        disabled={actions.exporting}
        aria-label={exportLabel}
        title={exportLabel}
      >
        <Download size={16} />
      </Button>
      {can.reminder ? (
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => open("reminder")}
          aria-label={`${m.calendar_default_reminder()}: ${name}`}
          title={m.calendar_default_reminder()}
        >
          <Bell size={16} />
        </Button>
      ) : null}
      {can.edit ? (
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => open("edit")}
          aria-label={`${m.calendar_edit()}: ${name}`}
          title={m.calendar_edit()}
        >
          <Pencil size={16} />
        </Button>
      ) : null}
      {can.link ? (
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => open("link")}
          aria-label={`${m.calendar_link()}: ${name}`}
          title={m.calendar_link()}
        >
          <Link size={16} />
        </Button>
      ) : null}
      {can.share ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => open("share")}
          aria-label={`${m.calendar_share()}: ${name}`}
        >
          <Share2 size={14} /> {m.calendar_share()}
        </Button>
      ) : null}
      {can.remove ? (
        <Button
          variant="ghost"
          size="iconSm"
          onClick={actions.remove}
          aria-label={`${m.calendar_delete()}: ${name}`}
          title={m.calendar_delete()}
        >
          <Trash2 size={16} />
        </Button>
      ) : null}
    </div>
  );
};

const SharedWith = ({ calendar }: { calendar: CalendarRef }) => {
  const { data: principals = [] } = usePrincipals();
  const { colleagues } = useColleagues();
  const published = useIsPublished(calendar);
  const shareWith = calendar.calendar.shareWith;
  const names = sharedWith(shareWith).map((id) => {
    const principal = principals.find((p) => p.id === id);
    return principal ? principalName(principal) : id;
  });
  const everyone =
    everyoneAccess(
      shareWith,
      colleagues.map((p) => p.id),
    ) === "availability";
  const parts = [
    names.length ? m.calendar_shared_with({ names: names.join(", ") }) : "",
    everyone ? m.calendar_availability_everyone() : "",
    published ? m.calendar_link() : "",
  ].filter(Boolean);
  return (
    <span className="truncate text-[12px] text-muted">
      {parts.length ? parts.join(" · ") : m.calendar_private()}
    </span>
  );
};

/** The public holidays of a state into a calendar of their own. */
const Holidays = () => {
  const addHolidays = useAddHolidays();
  const toast = useToast();
  const fail = useErrorToast();
  const [state, setState] = useState<State>("BW");

  const add = () =>
    addHolidays.mutate(state, {
      onSuccess: (count) =>
        toast.show(count ? m.calendar_holidays_added({ count }) : m.calendar_holidays_none()),
      onError: fail,
    });

  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-[12px] font-medium text-muted">{m.calendar_holidays()}</h3>
      <p className="m-0 text-[13px] text-muted">{m.calendar_holidays_hint()}</p>
      <div className="flex flex-wrap items-end gap-2">
        <StateSelect value={state} onValueChange={setState} className="flex-1" />
        <Button variant="outline" onClick={add} disabled={addHolidays.isPending}>
          {m.calendar_holidays_add()}
        </Button>
      </div>
    </section>
  );
};

/** All calendars: show/hide, share and delete own ones, create a new one. */
export const CalendarsDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { calendars } = useCalendarRefs();
  const { createOne } = useCalendarMutations();
  const fail = useErrorToast();
  const [name, setName] = useState("");
  const own = calendars.filter((c) => c.isPersonal);
  const shared = calendars.filter((c) => !c.isPersonal);

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    createOne.mutate(name.trim(), { onSuccess: () => setName(""), onError: fail });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={m.calendar_manage()}>
      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-[12px] font-medium text-muted">{m.calendar_my_calendars()}</h3>
        <Rows calendars={own} manage />
        <TasksToggle />
        <BirthdaysToggle />
        <form onSubmit={create} className="flex gap-2 pt-1">
          <Input
            aria-label={m.calendar_calendar_name()}
            placeholder={m.calendar_new_calendar()}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={createOne.isPending || !name.trim()}>
            {m.calendar_create()}
          </Button>
        </form>
      </section>
      <Holidays />
      <Subscriptions />
      <IcsImport />
      {shared.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="m-0 text-[12px] font-medium text-muted">{m.calendar_shared()}</h3>
          <Rows calendars={shared} manage />
        </section>
      ) : null}
    </Dialog>
  );
};
