import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { EventDialog } from "./event-dialog";

type Search = Record<string, string | undefined>;
const navigate = vi.fn((_options: { search: (prev: Search) => Search }) => Promise.resolve());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("./queries", () => ({ useSeries: () => ({ data: undefined, isPending: false }) }));
// What the user may do with the appointment, as its pane decides (event-actions.ts).
const may = vi.hoisted(() => ({ editable: true, mayDuplicate: true }));
vi.mock("./event-actions", () => ({ useEventPermissions: () => may }));
const details = vi.hoisted(() => ({ onDone: undefined as (() => void) | undefined }));
vi.mock("./event-details", () => ({
  EventDetails: (props: { onDone: () => void }) => {
    details.onDone = props.onDone;
    return null;
  },
}));
// What the editor got: the event to change, or the one to copy.
const editor = vi.hoisted(() => ({
  props: undefined as
    | {
        event?: CalendarEvent;
        copyOf?: CalendarEvent;
        onCancel: () => void;
        onDone: () => void;
      }
    | undefined,
}));
vi.mock("./event-editor", () => ({
  EventEditor: (props: NonNullable<typeof editor.props>) => {
    editor.props = props;
    return null;
  },
}));

afterEach(() => {
  cleanup();
  editor.props = undefined;
  navigate.mockClear();
  may.editable = true;
  may.mayDuplicate = true;
  details.onDone = undefined;
});

describe("EventDialog", () => {
  it("leaves an appointment opened meanwhile open when a deletion finishes late", async () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} />);
    // "Nur diesen Termin löschen": the refetch drops the date and the dialog with it; the user
    // opens the next date before the mutation resolves and `onDone` closes the dialog.
    await act(async () => details.onDone?.());
    const { search } = navigate.mock.calls.at(-1)![0];
    expect(search({ view: "agenda", event: "third", account: "d" })).toEqual({
      view: "agenda",
      event: "third",
      account: "d",
    });
    expect(search({ view: "agenda", event: "first", account: "d" })).toEqual({
      view: "agenda",
      event: undefined,
      account: "d",
      start: undefined,
    });
  });

  // "Bearbeiten" and "Duplizieren" in an appointment's right-click menu open it so (event-menu.tsx).
  it("starts editing the appointment when the address asks for it", () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="edit" />);

    expect(editor.props?.event).toBe(event);
    expect(editor.props?.copyOf).toBeUndefined();
  });

  it("starts with a copy of the appointment when the address asks for it", () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="copy" />);

    expect(editor.props?.event).toBeUndefined();
    expect(editor.props?.copyOf).toBe(event);
  });

  it("drops the editor from the address when the editor is left", async () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="copy" />);

    // Back to the appointment: a reload shows it, not the editor again.
    await act(async () => editor.props?.onCancel());
    const { search } = navigate.mock.calls.at(-1)![0];
    expect(search({ event: "first", account: "a", editor: "copy" })).toEqual({
      event: "first",
      account: "a",
      editor: undefined,
    });
  });

  it("drops the editor from the address when it closes", async () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="edit" />);

    // Saved: the editor closes the dialog.
    await act(async () => editor.props?.onDone());
    const { search } = navigate.mock.calls.at(-1)![0];
    expect(search({ event: "first", account: "a", editor: "edit" })).toEqual({
      event: undefined,
      account: "a",
      start: undefined,
      editor: undefined,
    });
  });

  // Sonst bekäme der nächste Klick auf eine Stunde das Ende eines früher aufgezogenen Zeitraums.
  it("nimmt beim Schließen Beginn und Ende des neuen Termins aus der Adresse", async () => {
    render(<EventDialog eventId="new" event={undefined} />);

    await act(async () => editor.props?.onDone());
    const { search } = navigate.mock.calls.at(-1)![0];
    const after = search({ event: "new", start: "2026-12-22T10:00", end: "2026-12-22T11:30" });
    expect(after.start).toBeUndefined();
    expect(after.end).toBeUndefined();
  });

  // The address may come from a link saved earlier: the editor only where the pane offers it.
  it("shows an invitation from others instead of editing it when the address asks", () => {
    may.editable = false;
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="edit" />);

    expect(editor.props).toBeUndefined();
    expect(details.onDone).toBeDefined();
  });

  it("copies nothing the pane would not copy when the address asks", () => {
    may.mayDuplicate = false;
    const event = { id: "first", title: "Privat" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="copy" />);

    expect(editor.props).toBeUndefined();
  });

  // Zurück im Browser führt dann nicht wieder in den Editor, den der Nutzer gerade verlassen hat.
  it("replaces the address with the editor in it when the editor is left", async () => {
    const event = { id: "first", title: "Wochenrunde" } as CalendarEvent;
    render(<EventDialog eventId="first" event={event} editor="edit" />);

    await act(async () => editor.props?.onCancel());
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate.mock.calls[0]![0]).toMatchObject({ to: "/calendar", replace: true });
  });
});
