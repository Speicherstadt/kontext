/** Show, answer, create, edit and duplicate an appointment, in a dialog (a sheet on phones). */
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { type CalendarEvent, eventTitle, isInstance } from "@/lib/jscalendar";
import { m } from "@/paraglide/messages";
import { useEventPermissions } from "./event-actions";
import { EventDetails } from "./event-details";
import { EventEditor } from "./event-editor";
import { useSeries } from "./queries";

type Props = {
  eventId: string;
  event: CalendarEvent | undefined;
  start?: string;
  /** Ende eines neuen Termins, wenn ein Zeitraum aufgezogen wurde. */
  end?: string;
  /** Opens in the editor or with a copy, as the event's right-click menu asks (event-menu.tsx). */
  editor?: "edit" | "copy";
  onClose?: () => void;
};

export const EventDialog = ({ eventId, event, start, end, editor: startMode, onClose }: Props) => {
  const navigate = useNavigate();
  const isNew = eventId === "new";
  const [mode, setMode] = useState<"show" | "edit" | "copy">(
    isNew ? "edit" : (startMode ?? "show"),
  );
  // A link saved earlier may ask for the editor where the pane offers none: then it shows.
  const may = useEventPermissions(event);
  const allowed = isNew || (mode === "edit" ? may.editable : mode !== "copy" || may.mayDuplicate);
  const editing = mode !== "show" && allowed;
  const copying = editing && mode === "copy";
  // An instance shows and edits the rule of its series.
  const { data: found, isPending: seriesPending } = useSeries(
    event && isInstance(event) ? event : undefined,
  );
  const series = found ?? undefined;
  // Only this dialog's appointment: a deletion resolves after its refetch has dropped the date,
  // by when another one may be open (search.event changed) and must stay so.
  const close =
    onClose ??
    (() =>
      navigate({
        to: "/calendar",
        search: (prev) =>
          prev.event === eventId
            ? { ...prev, event: undefined, start: undefined, end: undefined, editor: undefined }
            : prev,
      }));
  // Back to the event; the address no longer asks for the editor, so a reload shows the event.
  const show = () => {
    setMode("show");
    if (startMode)
      void navigate({
        to: "/calendar",
        search: (prev) => ({ ...prev, editor: undefined }),
        replace: true,
      });
  };
  if (!isNew && !event) return null;
  const waiting = event && isInstance(event) && seriesPending;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
      title={
        isNew
          ? m.calendar_new()
          : copying
            ? m.calendar_duplicate_title()
            : editing
              ? (event?.title ?? "")
              : eventTitle(event!, m.calendar_event_private())
      }
      // Editing gets room for the attendees' schedules.
      className={editing ? "md:w-[min(760px,calc(100vw-32px))]" : undefined}
    >
      {waiting ? (
        <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>
      ) : editing ? (
        <EventEditor
          // A copy is a new appointment, so the editor gets no event and no series.
          event={isNew || copying ? undefined : event}
          series={copying ? undefined : series}
          copyOf={copying ? event : undefined}
          start={start}
          end={end}
          onDone={close}
          onCancel={() => (isNew ? close() : show())}
        />
      ) : (
        <EventDetails
          event={event!}
          series={series}
          onEdit={() => setMode("edit")}
          onDuplicate={() => setMode("copy")}
          onDone={close}
        />
      )}
    </Dialog>
  );
};
