/**
 * Die Suchparameter der Routen: Ein ungültiger Wert in der Adresse (altes Lesezeichen, Tippfehler)
 * fällt weg, die Ansicht öffnet mit ihrem Standard statt der Fehlerseite des Routers.
 * Das „-“ am Anfang hält die Datei aus dem Routenbaum (routeFileIgnorePrefix von TanStack Router).
 */
import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/search-params";
import { routeTree } from "@/routeTree.gen";
import { Route as Calendar } from "./_app/calendar";
import { chatSearchSchema } from "./_app/chat";
import { Route as Compose } from "./_app/compose";
import { Route as Contacts } from "./_app/contacts";
import { Route as MailIndex } from "./_app/mail.index";
import { Route as Secure } from "./_app/secure";
import { Route as Settings } from "./_app/settings";
import { Route as Tasks } from "./_app/tasks";
import { Route as Login } from "./login";
import { Route as Rsvp } from "./rsvp";

const parse = (route: { options: { validateSearch?: unknown } }, search: string) =>
  (route.options.validateSearch as { parse: (value: unknown) => unknown }).parse(
    parseSearch(search),
  );

describe("calendar", () => {
  it("leaves out invalid values", () => {
    expect(
      parse(Calendar, "?date=morgen&view=list&event=true&account=true&start=false&editor=move"),
    ).toEqual({});
  });

  // Das Muster allein lässt Tage durch, die es nicht gibt; die Tagesansicht warf dann beim
  // Formatieren des Titels (RangeError) und zeigte die Fehlerseite.
  it("leaves out a date that does not exist", () => {
    expect(parse(Calendar, "?date=2026-13-45&view=day")).toEqual({ view: "day" });
    expect(parse(Calendar, "?date=2026-02-30")).toEqual({});
    expect(parse(Calendar, "?date=2028-02-29")).toEqual({ date: "2028-02-29" });
  });

  // Der Editor baut aus `start` das Formular eines neuen Termins und warf bei einem Wert, der kein
  // Zeitpunkt ist (RangeError in newEventForm).
  it("leaves out a start that is not a time", () => {
    expect(parse(Calendar, "?event=new&start=morgen")).toEqual({ event: "new" });
    expect(parse(Calendar, "?event=new&start=2026-12-12T25:00")).toEqual({ event: "new" });
    // `z.iso.datetime` nimmt immer auch ein „Z“ an; der Editor hängt „:00“ an und las daraus
    // „09:30Z:0“, also keine Zeit (RangeError in newEventForm).
    expect(parse(Calendar, "?event=new&start=2026-12-12T09:30Z")).toEqual({ event: "new" });
    expect(parse(Calendar, "?event=new&start=2026-12-12T09:30")).toEqual({
      event: "new",
      start: "2026-12-12T09:30",
    });
  });

  it("leaves out an end that is not a time, like a start", () => {
    expect(parse(Calendar, "?event=new&start=2026-12-12T09:30&end=2026-12-12T11Z")).toEqual({
      event: "new",
      start: "2026-12-12T09:30",
    });
    expect(parse(Calendar, "?event=new&start=2026-12-12T09:30&end=2026-12-12T11:15")).toEqual({
      event: "new",
      start: "2026-12-12T09:30",
      end: "2026-12-12T11:15",
    });
  });

  it("keeps the valid values", () => {
    expect(parse(Calendar, "?date=2026-12-12&view=list&event=e1")).toEqual({
      date: "2026-12-12",
      event: "e1",
    });
  });
});

describe("chat", () => {
  it("leaves out invalid values", () => {
    expect(chatSearchSchema.parse(parseSearch("?channel=true&message=false&thread=true"))).toEqual(
      {},
    );
  });

  it("keeps the valid values", () => {
    expect(chatSearchSchema.parse(parseSearch("?channel=c1&message=true&thread=m1"))).toEqual({
      channel: "c1",
      thread: "m1",
    });
  });
});

describe("contacts", () => {
  it("leaves out invalid values", () => {
    expect(parse(Contacts, "?id=true&account=true&book=false&edit=ja&q=true&manage=alle")).toEqual(
      {},
    );
  });

  it("keeps the valid values", () => {
    expect(parse(Contacts, "?id=c1&edit=true&manage=alle")).toEqual({ id: "c1", edit: true });
  });
});

describe("settings", () => {
  it("leaves out invalid values", () => {
    expect(parse(Settings, `?section=unbekannt&account=${"a".repeat(65)}`)).toEqual({});
  });

  it("keeps the valid values", () => {
    expect(parse(Settings, "?section=profile&account=true")).toEqual({ section: "profile" });
  });
});

describe("der Suchtext aus der Suche über alles", () => {
  it("gilt im Kalender, in den Kontakten und in den Aufgaben, wenn er Text ist", () => {
    for (const route of [Calendar, Contacts, Tasks]) {
      expect(parse(route, "?q=hoffmann%20angebot")).toEqual({ q: "hoffmann angebot" });
      expect(parse(route, "?q=true")).toEqual({});
    }
  });
});

describe("the other routes", () => {
  it("leave out invalid values", () => {
    expect(parse(MailIndex, "?compose=reply")).toEqual({});
    expect(parse(Compose, "?mailto=true&shared=false")).toEqual({});
    expect(parse(Secure, "?message=true")).toEqual({});
    expect(parse(Login, "?redirect=true&sso=false")).toEqual({});
    expect(parse(Rsvp, "?t=abc&r=vielleicht")).toEqual({ t: "abc" });
  });

  it("keep the valid values", () => {
    expect(parse(Compose, "?mailto=mailto%3Aa%40b.test&shared=true")).toEqual({
      mailto: "mailto:a@b.test",
    });
    expect(parse(Login, "?redirect=%2Fcalendar&sso=false")).toEqual({ redirect: "/calendar" });
  });
});

type AnyRoute = {
  id: string;
  options: { validateSearch?: unknown };
  children?: Record<string, AnyRoute> | AnyRoute[];
};

const allRoutes = (route: AnyRoute): AnyRoute[] => [
  route,
  ...Object.values(route.children ?? {}).flatMap(allRoutes),
];

// Auch ein Suchfeld, das später dazukommt, darf mit einem Wert, den es nicht lesen kann, nicht
// werfen; sonst zeigt der Router wieder die Fehlerseite.
describe("every route", () => {
  const withSearch = allRoutes(routeTree as unknown as AnyRoute).filter(
    (route) => route.options.validateSearch,
  );

  it("finds the routes with search", () => {
    expect(withSearch.length).toBeGreaterThanOrEqual(11);
  });

  it.each(withSearch.map((route) => [route.id, route] as const))(
    "%s reads any value without failing",
    (_, route) => {
      const schema = route.options.validateSearch as {
        shape: Record<string, unknown>;
        parse: (value: unknown) => unknown;
      };
      for (const key of Object.keys(schema.shape)) {
        expect(() => schema.parse({ [key]: { kein: "Wert" } }), key).not.toThrow();
      }
    },
  );
});
