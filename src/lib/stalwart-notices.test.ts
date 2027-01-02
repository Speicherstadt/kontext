import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "./jscalendar";
import {
  clearedWith,
  type EventNotice,
  eventChange,
  eventNow,
  isGranted,
  isShownShare,
  type ShareNotice,
  withoutRefilings,
} from "./stalwart-notices";

const event: CalendarEvent = {
  id: "",
  calendarIds: { a: true },
  title: "Heizung Müller",
  start: "2026-11-10T09:00:00",
  timeZone: "Europe/Berlin",
  duration: "PT1H",
};

const notice = (
  type: EventNotice["type"],
  eventPatch: EventNotice["eventPatch"] = null,
): EventNotice => ({
  id: "n1",
  created: "2026-11-05T10:00:00Z",
  changedBy: { name: "Sandra Klein", email: "sandra@weber-haustechnik.test" },
  type,
  calendarEventId: "e1",
  event,
  eventPatch,
});

const share = (
  objectType: string,
  oldRights: Record<string, boolean>,
  newRights: Record<string, boolean>,
): ShareNotice => ({
  id: "s1",
  created: "2026-11-05T10:00:00Z",
  changedBy: { name: "Anna Weber" },
  objectType,
  objectAccountId: "anna",
  objectId: "c1",
  oldRights,
  newRights,
});

describe("eventChange", () => {
  it("calls a new start or length a move", () => {
    expect(eventChange(notice("updated", { start: "2026-11-11T09:00:00" }))).toBe("moved");
    expect(eventChange(notice("updated", { duration: "PT2H" }))).toBe("moved");
  });

  it("calls a deleted or cancelled event cancelled", () => {
    expect(eventChange(notice("destroyed"))).toBe("cancelled");
    expect(eventChange(notice("updated", { status: "cancelled" }))).toBe("cancelled");
  });

  it("calls other edits a change", () => {
    expect(eventChange(notice("updated", { title: "Heizung Meyer" }))).toBe("changed");
    expect(eventChange(notice("updated", { "locations/l1/name": "Lager" }))).toBe("changed");
  });

  it("leaves out new events and participants' answers", () => {
    expect(eventChange(notice("created"))).toBeNull();
    expect(
      eventChange(
        notice("updated", { "participants/p1/participationStatus": "accepted", sequence: 2 }),
      ),
    ).toBeNull();
    // Stalwart counts the sequence up with every change (seen on 1.0.3).
    expect(eventChange(notice("updated", { title: "Neu", sequence: 2 }))).toBe("changed");
  });
});

describe("Einstellungen der Einladung und des Entwurfs", () => {
  // So gemessen an Stalwart 1.4.0; null, weil ein fertiger Entwurf `isDraft` verliert.
  it.each([
    { hideAttendees: true, sequence: 1 },
    { mayInviteSelf: true, sequence: 2 },
    { mayInviteOthers: null, sequence: 3 },
    { isDraft: null },
  ])("zählen nicht als Änderung: %o", (patch) => {
    expect(eventChange(notice("updated", patch))).toBeNull();
    expect(eventChange(notice("updated", { ...patch, title: "Neu" }))).toBe("changed");
  });
});

describe("withoutRefilings", () => {
  const entry = (id: string, type: EventNotice["type"], changes: Partial<CalendarEvent> = {}) => ({
    ...notice(type),
    id,
    event: { ...event, ...changes },
  });
  const changes = (history: EventNotice[], existing: string[]) =>
    withoutRefilings(
      history.filter((n) => n.type !== "created"),
      history.filter((n) => n.type !== "updated"),
      new Set(existing),
    ).map(eventChange);

  it("meldet einen Wechsel des Kalenders nicht als abgesagt", () => {
    expect(changes([entry("2", "created"), entry("1", "destroyed")], ["e1"])).toEqual([null]);
  });

  it("nennt einen gelöschten Termin einmal abgesagt, auch wenn er vorher den Kalender wechselte", () => {
    const history = [
      entry("4", "destroyed"),
      entry("3", "created"),
      entry("2", "destroyed"),
      entry("1", "created"),
    ];
    expect(changes(history, [])).toEqual(["cancelled", null]);
  });

  it("nennt eine neue Zeit, die mit dem Kalender kam, verschoben und zeigt sie", () => {
    const start = "2026-11-12T10:00:00";
    const history = [entry("2", "created", { start }), entry("1", "destroyed")];
    expect(changes(history, ["e1"])).toEqual(["moved"]);
    const [moved] = withoutRefilings([history[1]!], history, new Set(["e1"]));
    expect(eventNow(moved!)?.start).toBe(start);
  });

  it("lässt weg, was nur aus einem von mehreren Kalendern verschwand", () => {
    expect(changes([entry("1", "destroyed")], ["e1"])).toEqual([null]);
  });

  it("nennt einen Termin aus mehreren Kalendern einmal abgesagt, der nacheinander aus allen verschwand", () => {
    expect(changes([entry("2", "destroyed"), entry("1", "destroyed")], [])).toEqual([
      "cancelled",
      null,
    ]);
  });

  it("nennt abgesagt, was in einen Kalender wechselte, den die Person nicht sieht", () => {
    expect(changes([entry("1", "destroyed")], [])).toEqual(["cancelled"]);
  });

  it("behält eine Verschiebung, auch wenn der Termin danach den Kalender wechselte", () => {
    const moved = { ...entry("1", "updated"), eventPatch: { start: "2026-11-12T09:00:00" } };
    expect(changes([entry("3", "created"), entry("2", "destroyed"), moved], ["e1"])).toEqual([
      null,
      "moved",
    ]);
  });

  it("vergleicht nur mit dem Eintrag im neuen Kalender, nicht mit einem späteren Entfernen", () => {
    const later = entry("2", "destroyed", { start: "2026-11-12T09:00:00" });
    expect(changes([later, entry("1", "destroyed")], [])).toEqual(["cancelled", null]);
  });

  it.each([
    ["neu", {}, { description: "Leiter mitbringen" }],
    ["weg", { description: "Leiter mitbringen" }, {}],
  ])("nennt geändert, wenn die Beschreibung mit dem Kalender %s ist", (_, before, after) => {
    expect(
      changes([entry("2", "created", after), entry("1", "destroyed", before)], ["e1"]),
    ).toEqual(["changed"]);
  });

  it("hält gleiche Orte nicht für eine Änderung", () => {
    const at = () => ({ locations: { l1: { name: "Lager" } } });
    expect(changes([entry("2", "created", at()), entry("1", "destroyed", at())], ["e1"])).toEqual([
      null,
    ]);
  });
});

describe("clearedWith", () => {
  it("nimmt die älteren, nicht gezeigten Hinweise zum selben Termin mit", () => {
    const list = [
      { ...notice("destroyed"), id: "5" },
      { ...notice("updated", {}), id: "4" },
      { ...notice("updated", { title: "Neu" }), id: "3" },
      { ...notice("updated", {}), id: "2", calendarEventId: "e2" },
    ];
    expect(clearedWith(list, "5")).toEqual(["5", "4"]);
    expect(clearedWith(list, "3")).toEqual(["3"]);
  });
});

describe("eventChange of what Kontext's server wrote", () => {
  // A subscribed calendar (server/subscriptions/) is written with the server's key; Stalwart
  // records each changed or dropped event of the feed as someone else's change (seen on 1.0.3).
  const by = (changedBy: EventNotice["changedBy"]) => ({
    ...notice("updated", { title: "Restmüll (verlegt)", sequence: 1 }),
    changedBy,
  });

  it("leaves out the changes of the server's account and of the admin without an address", () => {
    expect(
      eventChange(
        by({ name: "Kontext-Server (Firmenverwaltung)", email: "kontext-server@firma.de" }),
      ),
    ).toBeNull();
    expect(
      eventChange({
        ...by({ name: "Recovery admin account", email: null }),
        type: "destroyed",
      }),
    ).toBeNull();
  });

  it("keeps colleagues and an outside organizer", () => {
    expect(eventChange(by({ name: "Sandra Klein", email: "sandra@firma.de" }))).toBe("changed");
    expect(eventChange(by({ name: "kunde@example.test", email: "kunde@example.test" }))).toBe(
      "changed",
    );
  });
});

describe("eventNow", () => {
  it("nennt keinen Termin ohne lesbaren Beginn", () => {
    const { start: _start, ...undated } = event;
    expect(eventNow({ ...notice("updated"), event: undated as CalendarEvent })).toBeNull();
  });

  it("applies the patch's whole properties to the snapshot before the change", () => {
    const now = eventNow(
      notice("updated", { start: "2026-11-11T14:00:00", "locations/l1/name": "Lager" }),
    );
    expect(now?.start).toBe("2026-11-11T14:00:00");
    expect(now?.title).toBe("Heizung Müller");
    expect(now).not.toHaveProperty("locations/l1/name");
  });

  it("is null without a snapshot", () => {
    expect(eventNow({ ...notice("destroyed"), event: null })).toBeNull();
  });
});

describe("shares", () => {
  it("tells a grant to read from a revocation", () => {
    expect(isGranted(share("Calendar", {}, { mayReadItems: true }))).toBe(true);
    expect(isGranted(share("Calendar", { mayReadItems: true }, { mayReadItems: false }))).toBe(
      false,
    );
    expect(isGranted(share("AddressBook", {}, { mayRead: true }))).toBe(true);
  });

  it("shows calendars and address books one may read now or no longer", () => {
    expect(isShownShare(share("Calendar", {}, { mayReadItems: true }))).toBe(true);
    expect(isShownShare(share("Calendar", { mayReadItems: true }, {}))).toBe(true);
    expect(isShownShare(share("AddressBook", {}, { mayRead: true }))).toBe(true);
  });

  it("leaves out free and busy times, more rights and mail folders", () => {
    expect(isShownShare(share("Calendar", {}, { mayReadFreeBusy: true }))).toBe(false);
    expect(
      isShownShare(
        share("Calendar", { mayReadItems: true }, { mayReadItems: true, mayWriteAll: true }),
      ),
    ).toBe(false);
    expect(isShownShare(share("Mailbox", {}, { mayReadItems: true }))).toBe(false);
  });
});
