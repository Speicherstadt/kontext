import { describe, expect, it } from "vitest";
import { eventFields, eventPatchFields } from "./event-fields";

const START = "2026-12-28T10:00:00";

/** Eine Serie, wie Stalwart 1.3.2 sie aus einer Datei mit vielen Angaben liest (gekürzt). */
const rich = {
  "@type": "Event",
  id: null,
  uid: "r1",
  sequence: 3,
  start: START,
  timeZone: "Europe/Berlin",
  duration: "PT1H30M",
  title: "Wartung",
  priority: 1,
  color: "red",
  keywords: { Heizung: true },
  privacy: "private",
  locations: { l: { "@type": "Location", name: "Halle", coordinates: "geo:52.1,13.2" } },
  virtualLocations: { v: { "@type": "VirtualLocation", uri: "https://x.example/v" } },
  links: { a: { "@type": "Link", href: "https://x.example/a.pdf", rel: "enclosure" } },
  participants: {
    j: {
      "@type": "Participant",
      calendarAddress: "mailto:j@x.example",
      roles: { attendee: true },
      expectReply: true,
      kind: "location",
    },
  },
  alerts: {
    k1: { action: "display", trigger: { "@type": "OffsetTrigger", offset: "-PT15M" } },
    k2: {
      action: "email",
      acknowledged: "2026-12-28T08:00:00Z",
      trigger: { "@type": "AbsoluteTrigger", when: "2026-12-28T08:00:00Z" },
      relatedTo: { k1: { relation: { parent: true } } },
    },
  },
  recurrenceRule: {
    frequency: "yearly",
    interval: 2,
    firstDayOfWeek: "su",
    byDay: [{ day: "mo", nthOfPeriod: -1 }, { day: "tu" }],
    byMonth: ["3", "12"],
    bySetPosition: [1],
    until: "2031-01-01T00:00:00",
  },
  recurrenceOverrides: {
    "2028-12-25T10:00:00": { excluded: true },
    "2028-12-26T10:00:00": {
      start: "2028-12-29T12:00:00",
      title: "Wartung im Hof",
      alerts: null,
      priority: null,
      "locations/l": null,
      "locations/m": { "@type": "Location", name: "Hof" },
      "participants/j/kind": null,
      "participants/j/participationStatus": "declined",
    },
  },
  iCalendar: { name: "vevent", properties: [["x-foo", {}, "unknown", "bar"]] },
};

describe("eventFields", () => {
  it("lässt einen gültigen Termin denselben, mit allem, was Kontext nicht kennt", () => {
    expect(eventFields(rich)).toBe(rich);
  });

  it("lässt null, wo der Typ es erlaubt", () => {
    const event = {
      start: START,
      timeZone: null,
      links: null,
      alerts: null,
      recurrenceRule: null,
      recurrenceOverrides: null,
      recurrenceId: null,
      baseEventId: null,
    };
    expect(eventFields(event)).toBe(event);
    expect(eventFields({ start: START, title: null, locations: null })).toEqual({ start: START });
  });

  it("nimmt nur heraus, was seine Form nicht hat, und behält den Rest daneben", () => {
    expect(
      eventFields({
        ...rich,
        showWithoutTime: "ja",
        locations: { ...rich.locations, x: ["Hof"], y: { name: 5, coordinates: "geo:1,2" } },
        alerts: { k1: rich.alerts.k1, k3: { action: "display", trigger: 5 }, k4: "bald" },
        links: { a: rich.links.a, b: 5 },
      }),
    ).toEqual({
      ...rich,
      locations: { ...rich.locations, y: { coordinates: "geo:1,2" } },
      alerts: { k1: rich.alerts.k1, k3: { action: "display" } },
      links: { a: rich.links.a },
    });
  });

  it("prüft auch Online-Orte und worauf sich eine Erinnerung bezieht", () => {
    const { virtualLocations, alerts } = rich;
    expect(
      eventFields({
        virtualLocations: { ...virtualLocations, w: { name: 5, uri: ["x"], features: {} } },
        alerts: { k2: { ...alerts.k2, relatedTo: { k1: { relation: { parent: "ja" } }, k3: 5 } } },
      }),
    ).toEqual({
      virtualLocations: { ...virtualLocations, w: { features: {} } },
      alerts: { k2: { ...alerts.k2, relatedTo: { k1: { relation: {} } } } },
    });
  });

  it("liest von einer Regel, was gilt; ohne frequency gibt es keine (RFC 8984 §4.3.3)", () => {
    const rule = (recurrenceRule: unknown) =>
      eventFields<{ recurrenceRule?: unknown }>({ recurrenceRule }).recurrenceRule;
    expect(
      rule({ frequency: "weekly", byDay: [5, { nthOfPeriod: 1 }], byMonth: [3, "12"], until: "x" }),
    ).toEqual({ frequency: "weekly", byMonth: ["12"] });
    expect(rule({ frequency: "weekly", until: "2026-12-31" })).toEqual({
      frequency: "weekly",
      until: "2026-12-31",
    });
    expect(rule({ interval: 2 })).toBeUndefined();
    expect(rule("weekly")).toBeUndefined();
  });

  it("nimmt Zeiten nur, wenn sie lesbar sind", () => {
    const times = { start: "bald", recurrenceId: "2026-12", utcStart: "bald", utcEnd: 5 };
    expect(eventFields(times)).toEqual({});
    const valid = {
      start: START,
      recurrenceId: START,
      utcStart: "2026-12-28T09:00:00Z",
      utcEnd: "2026-12-28T10:00:00Z",
    };
    expect(eventFields(valid)).toBe(valid);
  });

  it("behandelt geerbte Namen wie jeden anderen Schlüssel", () => {
    const event = JSON.parse(
      '{"constructor":5,"locations":{"__proto__":{"name":"Hof"},"toString":5}}',
    );
    const read = eventFields(event) as typeof event;
    expect(read.constructor).toBe(5);
    expect(JSON.stringify(read.locations)).toBe('{"__proto__":{"name":"Hof"}}');
  });
});

describe("eventPatchFields", () => {
  it("prüft den Wert nach der Stelle, auf die der Schlüssel zeigt", () => {
    expect(
      eventPatchFields({
        title: "Aufmaß",
        "locations/l/name": 5,
        "locations/m": { name: 5, description: "Tor 2" },
        "participants/j/roles/chair": true,
        "participants/j/name": null,
        "title/x": null,
        "recurrenceRule/byDay/0": { day: "mo" },
        "x-fremd/y": 5,
      }),
    ).toEqual({
      title: "Aufmaß",
      "locations/m": { description: "Tor 2" },
      "participants/j/roles/chair": true,
      "participants/j/name": null,
      "x-fremd/y": 5,
    });
  });

  it("liest auch die Änderung an einem schon geänderten Termin einer Serie", () => {
    // Schlüssel, wie Stalwart sie bildet (crates/jmap/src/calendar_event_notification/patch.rs).
    const date = "recurrenceOverrides/2026-12-28T10:00:00";
    const changes = {
      [`${date}/start`]: "2026-12-29T10:00:00",
      [`${date}/title`]: "Aufmaß",
      [`${date}/duration`]: null,
      [`${date}/locations~1l~1name`]: "Hof",
      [`${date}/participants~1a~01b~1name`]: "Petra",
    };
    expect(eventPatchFields(changes)).toBe(changes);
    expect(
      eventPatchFields({
        ...changes,
        [`${date}/title`]: 5,
        [`${date}/locations~1l~1name`]: 5,
        "recurrenceOverrides/bald/title": "Aufmaß",
      }),
    ).toEqual({
      [`${date}/start`]: "2026-12-29T10:00:00",
      [`${date}/duration`]: null,
      [`${date}/participants~1a~01b~1name`]: "Petra",
    });
  });

  it("nimmt einem Termin nicht den Beginn", () => {
    expect(eventPatchFields({ start: null, duration: null })).toEqual({ duration: null });
  });
});
