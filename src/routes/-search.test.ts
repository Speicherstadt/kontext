/**
 * The search of the routes: an invalid value in the address (an old bookmark, a typo) leaves the
 * field out, so the page opens with its default instead of the router's error page.
 * The leading "-" keeps this file out of the route tree (TanStack Router's routeFileIgnorePrefix).
 */
import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/search-params";
import { Route as Calendar } from "./_app/calendar";
import { chatSearchSchema } from "./_app/chat";
import { Route as Compose } from "./_app/compose";
import { Route as Contacts } from "./_app/contacts";
import { Route as MailIndex } from "./_app/mail.index";
import { Route as Secure } from "./_app/secure";
import { Route as Settings } from "./_app/settings";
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

describe("the other routes", () => {
  it("leave out invalid values", () => {
    expect(parse(MailIndex, "?compose=reply")).toEqual({});
    expect(parse(Compose, "?mailto=true&shared=false")).toEqual({});
    expect(parse(Secure, "?message=true")).toEqual({});
    expect(parse(Login, "?redirect=true&sso=false")).toEqual({});
    expect(parse(Rsvp, "?t=abc&r=vielleicht")).toEqual({ t: "abc" });
  });
});
