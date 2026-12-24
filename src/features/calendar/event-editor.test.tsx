import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/dialog";
import { m } from "@/paraglide/messages";
import { EventEditor } from "./event-editor";

// jsdom has neither; Radix Select calls them when the list opens.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

/** Opens a Select's list from the keyboard and picks the option by its label. */
const choose = (trigger: HTMLElement, label: string) => {
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: label }));
};

/** The labels of a Select's options; opens the list and closes it again. */
const optionLabels = (trigger: HTMLElement) => {
  fireEvent.keyDown(trigger, { key: "Enter" });
  const labels = screen.getAllByRole("option").map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  return labels;
};

const anna = { name: "Anna Weber", email: "anna@weber.test" };

vi.mock("@/auth/session", () => ({
  useSession: () => ({ data: { username: "jonas@weber.test" } }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/calls/meeting-field", () => ({ MeetingField: () => null }));
vi.mock("@/features/documents/document-actions", () => ({ EventDocuments: () => null }));
vi.mock("@/features/documents/use-share-with", () => ({
  useShareWith: () => ({ event: vi.fn() }),
}));
vi.mock("@/contacts-core/use-suggestions", () => ({
  useAddressSuggestions: () => [anna],
}));
const hint = vi.hoisted(() => ({ inside: null as string[] | null }));
vi.mock("@/mail-core/external-hint", () => ({ useInsideDomains: () => hint.inside }));
const captured = vi.hoisted(() => ({ editing: null as { invited: Set<string> } | null }));
vi.mock("./availability-panel", () => ({
  AvailabilityPanel: (props: { editing: { invited: Set<string> } | null }) => {
    captured.editing = props.editing;
    return null;
  },
}));
const changeFollowing = vi.fn(async () => {});
const updateEvent = vi.fn(async () => {});
vi.mock("./split-series", () => ({
  useSplitSeries: () => ({ changeFollowing, endBeforeDate: vi.fn(), isPending: false }),
}));
vi.mock("./place-queries", () => ({ usePlaceSuggestions: () => [] }));
vi.mock("./resource-field", () => ({ ResourceField: () => null, useResourceKinds: () => ({}) }));
const refs = vi.hoisted(() => ({ calendars: [] as unknown[] }));
const createEvent = vi.fn(async (_input: { event: Record<string, unknown> }) => {});
vi.mock("./queries", () => ({
  calendarOption: (calendar: { key: string }) => ({ value: calendar.key, label: "Kalender" }),
  calendarOf: () => refs.calendars[0],
  useCalendarRefs: () => refs,
  useMyAddresses: () => ["jonas@weber.test"],
}));
vi.mock("./mutations", () => ({
  useEventMutations: () => ({
    create: { mutateAsync: createEvent, isPending: false },
    update: { mutateAsync: updateEvent, isPending: false },
  }),
}));

afterEach(cleanup);

describe("EventEditor attendees", () => {
  it("keeps the name typed with an address on its chip", () => {
    render(<EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    const field = screen.getByRole("combobox", { name: "Teilnehmer" });
    fireEvent.change(field, { target: { value: "Petra Keller <petra@keller.test>" } });
    act(() => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    // The composer shows "Petra Keller" for the same input; the attendee chip drops the name.
    expect(screen.getByTitle("petra@keller.test").textContent).toContain("Petra Keller");
  });

  it("Escape closes the open suggestion list, not the appointment dialog", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Neuer Termin">
        <EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />
      </Dialog>,
    );
    const field = screen.getByRole("combobox", { name: "Teilnehmer" });
    fireEvent.change(field, { target: { value: "ann" } });
    expect(screen.getByRole("option", { name: /Anna Weber/ })).toBeTruthy();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("EventEditor times", () => {
  it("moves the end with the start, keeping the length", () => {
    render(<EventEditor start="2026-10-31T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Beginn Uhrzeit"), { target: { value: "17:30" } });
    expect((screen.getByLabelText("Ende Uhrzeit") as HTMLInputElement).value).toBe("18:30");
  });

  // A date field reports "" while a part of it is retyped (Backspace in Chrome).
  it("moves the end date after the start date was empty for a moment", () => {
    render(<EventEditor start="2026-10-31T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    const date = screen.getByLabelText("Beginn Datum");
    fireEvent.change(date, { target: { value: "" } });
    fireEvent.change(date, { target: { value: "2026-11-02" } });
    expect((screen.getByLabelText("Ende Datum") as HTMLInputElement).value).toBe("02.11.2026");
  });
});

describe("EventEditor reminder", () => {
  it("offers how long before and how, and keeps a reminder when it becomes all-day", () => {
    render(<EventEditor start="2026-10-31T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    const when = screen.getByLabelText("Erinnerung");
    expect(when.textContent).toContain("15 Minuten vorher");
    choose(when, "1 Tag vorher");
    choose(screen.getByLabelText("Erinnern per"), "Mail");
    expect(when.textContent).toContain("1 Tag vorher");
    fireEvent.click(screen.getByLabelText("Ganztägig"));
    expect(optionLabels(screen.getByLabelText("Erinnerung"))).toEqual([
      "Keine",
      "Am Tag",
      "1 Tag vorher",
      "2 Tage vorher",
      "1 Woche vorher",
    ]);
    expect(screen.getByLabelText("Erinnern per").textContent).toContain("Mail");
    choose(screen.getByLabelText("Erinnerung"), "Keine");
    expect(screen.queryByLabelText("Erinnern per")).toBeNull();
  });
});

describe("EventEditor series", () => {
  const series = {
    id: "s",
    accountId: "a",
    calendarIds: { c: true },
    title: "Teambesprechung",
    start: "2026-11-02T10:00:00",
    timeZone: "Europe/Berlin",
    duration: "PT1H",
    recurrenceRule: { "@type": "RecurrenceRule" as const, frequency: "weekly" as const, count: 10 },
  };
  const date = (recurrenceId: string) => ({
    ...series,
    id: `i-${recurrenceId}`,
    baseEventId: "s",
    recurrenceId,
    start: recurrenceId,
    recurrenceRule: undefined,
  });

  it("starts a new series from this date with the changes", async () => {
    const instance = date("2026-11-16T10:00:00");
    render(<EventEditor event={instance} series={series} onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Dieser und alle folgenden"));
    // The rule of the series is there to change, as for the whole series.
    expect(screen.getByLabelText("Wiederholen")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Jour fixe" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(changeFollowing).toHaveBeenCalledWith(
      instance,
      series,
      expect.objectContaining({
        title: "Jour fixe",
        start: "2026-11-16T10:00:00",
        recurrenceRule: expect.objectContaining({ frequency: "weekly", count: 10 }),
      }),
    );
  });

  it("changes the whole series when it is its first date", async () => {
    changeFollowing.mockClear();
    updateEvent.mockClear();
    render(
      <EventEditor
        event={date("2026-11-02T10:00:00")}
        series={series}
        onDone={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText("Dieser und alle folgenden"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(changeFollowing).not.toHaveBeenCalled();
    expect(updateEvent).toHaveBeenCalledWith(expect.objectContaining({ id: "s" }));
  });
});

describe("EventEditor private date of a series", () => {
  const series = {
    id: "s",
    accountId: "a",
    calendarIds: { "1": true },
    title: "Physiotherapie",
    start: "2026-11-02T10:00:00",
    timeZone: "Europe/Berlin",
    duration: "PT1H",
    recurrenceRule: { "@type": "RecurrenceRule" as const, frequency: "weekly" as const, count: 10 },
  };
  const instance = {
    ...series,
    id: "i-2026-11-16",
    baseEventId: "s",
    recurrenceId: "2026-11-16T10:00:00",
    start: "2026-11-16T10:00:00",
    recurrenceRule: undefined,
  };
  afterEach(() => {
    refs.calendars = [];
    updateEvent.mockClear();
  });

  // Stalwart drops `privacy` from a patch of one date (is_forbidden_override_patch in
  // crates/calcard/src/jscalendar/types.rs, is_ignored_override_key in overrides.rs): the
  // series stays as it was, so "Privat" ticked for one date must reach the series.
  it("makes the series private when Privat is ticked for this date only", async () => {
    refs.calendars = [
      {
        key: "a/1",
        accountId: "a",
        isPersonal: true,
        isOwner: true,
        mayWrite: true,
        calendar: { id: "1" },
      },
    ];
    render(<EventEditor event={instance} series={series} onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Privat/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(updateEvent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s", patch: expect.objectContaining({ privacy: "private" }) }),
    );
  });
});

describe("EventEditor reminder of a new appointment", () => {
  const dayBefore = {
    reminder: {
      "@type": "Alert",
      trigger: { "@type": "OffsetTrigger", offset: "-P1D", relativeTo: "start" },
      action: "email",
    },
  };
  const onTheDay = {
    reminder: {
      "@type": "Alert",
      trigger: { "@type": "OffsetTrigger", offset: "PT9H", relativeTo: "start" },
      action: "display",
    },
  };
  afterEach(() => {
    refs.calendars = [];
    createEvent.mockClear();
  });

  it("takes the calendar's default reminder, for times and all day", async () => {
    refs.calendars = [
      {
        key: "a/1",
        accountId: "a",
        isPersonal: true,
        mayWrite: true,
        calendar: {
          id: "1",
          isDefault: true,
          defaultAlertsWithTime: dayBefore,
          defaultAlertsWithoutTime: onTheDay,
        },
      },
    ];
    render(<EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText("Erinnerung").textContent).toContain("1 Tag vorher");
    expect(screen.getByLabelText("Erinnern per").textContent).toContain("Mail");
    fireEvent.click(screen.getByLabelText("Ganztägig"));
    expect(screen.getByLabelText("Erinnerung").textContent).toContain("Am Tag");
    fireEvent.click(screen.getByLabelText("Ganztägig"));
    fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Abnahme" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(createEvent.mock.calls[0]?.[0].event.alerts).toEqual({
      reminder: {
        "@type": "Alert",
        trigger: { "@type": "OffsetTrigger", offset: "-P1D", relativeTo: "start" },
        action: "email",
      },
    });
  });

  it("keeps the usual 15 minutes without a default, and what was picked", async () => {
    refs.calendars = [
      {
        key: "a/1",
        accountId: "a",
        isPersonal: true,
        mayWrite: true,
        calendar: { id: "1", isDefault: true, defaultAlertsWithTime: {} },
      },
    ];
    render(<EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText("Erinnerung").textContent).toContain("15 Minuten vorher");
    choose(screen.getByLabelText("Erinnerung"), "1 Stunde vorher");
    fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Abnahme" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(createEvent.mock.calls[0]?.[0].event.alerts).toMatchObject({
      reminder: { trigger: { offset: "-PT1H" }, action: "display" },
    });
  });
});

describe("EventEditor invitations outside the company", () => {
  afterEach(() => {
    refs.calendars = [];
    hint.inside = null;
    createEvent.mockClear();
  });

  const invite = async (address: string) => {
    refs.calendars = [
      { key: "a/1", accountId: "a", isPersonal: true, mayWrite: true, calendar: { id: "1" } },
    ];
    render(<EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Abnahme" } });
    const field = screen.getByRole("combobox", { name: "Teilnehmer" });
    fireEvent.change(field, { target: { value: address } });
    act(() => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
  };

  it("asks before inviting someone outside, and invites after the answer", async () => {
    hint.inside = ["weber.test"];
    await invite("kunde@example.test");
    expect(createEvent).not.toHaveBeenCalled();
    const question = screen.getByRole("dialog", { name: "An externe Empfänger senden?" });
    expect(question.textContent).toContain("kunde@example.test");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Trotzdem senden" }));
    });
    expect(createEvent).toHaveBeenCalledTimes(1);
  });

  it("does not ask for colleagues, nor while the hint is off", async () => {
    hint.inside = ["weber.test"];
    await invite("anna@weber.test");
    expect(createEvent).toHaveBeenCalledTimes(1);
    cleanup();
    hint.inside = null;
    await invite("kunde@example.test");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(createEvent).toHaveBeenCalledTimes(2);
  });

  it("asks for a copy too: it invites everyone on it afresh", async () => {
    hint.inside = ["weber.test"];
    refs.calendars = [
      { key: "a/1", accountId: "a", isPersonal: true, mayWrite: true, calendar: { id: "1" } },
    ];
    const original = {
      id: "e1",
      accountId: "a",
      calendarIds: { "1": true },
      title: "Abnahme",
      start: "2026-11-02T09:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H",
      participants: {
        organizer: { calendarAddress: "mailto:jonas@weber.test", roles: { owner: true } },
        a0: { calendarAddress: "mailto:kunde@example.test", roles: { attendee: true } },
      },
    };
    render(<EventEditor copyOf={original} onDone={vi.fn()} onCancel={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    expect(createEvent).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "An externe Empfänger senden?" }).textContent,
    ).toContain("kunde@example.test");
  });
});

describe("EventEditor organizer of a shared mailbox's appointment", () => {
  afterEach(() => {
    refs.calendars = [];
    updateEvent.mockClear();
  });

  // Anna entered it in info@'s calendar and invited Jonas and the customer; Jonas changes it.
  it("keeps the editing user on it when they are one of its attendees", async () => {
    refs.calendars = [
      {
        key: "info/1",
        accountId: "info",
        isPersonal: false,
        isOwner: true,
        ownerEmail: "info@weber.test",
        mayWrite: true,
        calendar: { id: "1" },
      },
    ];
    const event = {
      id: "e1",
      accountId: "info",
      calendarIds: { "1": true },
      title: "Abnahme",
      start: "2026-11-02T09:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H",
      organizerCalendarAddress: "mailto:info@weber.test",
      participants: {
        organizer: {
          calendarAddress: "mailto:info@weber.test",
          roles: { owner: true, attendee: true },
        },
        a0: { calendarAddress: "mailto:jonas@weber.test", roles: { attendee: true } },
        a1: { calendarAddress: "mailto:kunde@example.test", roles: { attendee: true } },
      },
    };
    render(<EventEditor event={event} onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Titel"), { target: { value: "Abnahme Bad" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    });
    const { patch } = (
      updateEvent.mock.calls[0] as unknown as [{ patch: Record<string, unknown> }]
    )[0];
    const addresses = Object.values(
      patch.participants as Record<string, { calendarAddress: string }>,
    ).map((participant) => participant.calendarAddress);
    expect(addresses).toEqual([
      "mailto:info@weber.test",
      "mailto:jonas@weber.test",
      "mailto:kunde@example.test",
    ]);
  });

  it("schließt gebuchte Räume beim Bearbeiten in editing.invited ein, damit sie nicht mit sich selbst kollidieren", () => {
    captured.editing = null;
    const event = {
      id: "e-room",
      accountId: "jonas",
      calendarIds: { "1": true },
      title: "Besprechung",
      start: "2026-11-02T09:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H",
      organizerCalendarAddress: "mailto:jonas@weber.test",
      participants: {
        organizer: {
          calendarAddress: "mailto:jonas@weber.test",
          roles: { owner: true, attendee: true },
        },
        r0: {
          calendarAddress: "mailto:raum1@weber.test",
          kind: "location" as const,
          roles: { attendee: true },
        },
      },
    };
    render(<EventEditor event={event} onDone={vi.fn()} onCancel={vi.fn()} />);
    const editing = captured.editing as { invited: Set<string> } | null;
    expect(editing?.invited.has("raum1@weber.test")).toBe(true);
  });
});

describe("EventEditor: Privat", () => {
  afterEach(() => {
    refs.calendars = [];
  });

  it("heißt „Privat“ und wird durch den Hinweis beschrieben, der nicht im Namen steht", () => {
    refs.calendars = [
      {
        key: "a/1",
        accountId: "a",
        isPersonal: true,
        isOwner: true,
        mayWrite: true,
        calendar: { id: "1" },
      },
    ];
    render(<EventEditor start="2026-11-02T09:00" onDone={vi.fn()} onCancel={vi.fn()} />);
    screen.getByRole("checkbox", {
      name: m.calendar_event_private(),
      description: m.calendar_event_private_hint(),
    });
  });
});
