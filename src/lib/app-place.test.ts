import { describe, expect, it } from "vitest";
import { placeOf } from "./app-place";

const searchOf = (pathname: string, search: Record<string, unknown>) =>
  placeOf(pathname, search)?.search;

describe("placeOf", () => {
  it("merkt sich Ansicht und Tag im Kalender, nicht den offenen Termin und die Suche", () => {
    const search = { date: "2027-03-01", view: "month", event: "new", start: "x", q: "Bau" };
    expect(placeOf("/calendar", search)).toEqual({
      app: "/calendar",
      to: "/calendar",
      search: { date: "2027-03-01", view: "month" },
    });
  });

  it("merkt sich Board und Darstellung der Aufgaben, nicht die offene Aufgabe", () => {
    expect(searchOf("/tasks", { board: "b1", mode: "list", task: "t1" })).toEqual({
      board: "b1",
      mode: "list",
    });
  });

  it("merkt sich den offenen Kontakt ohne den Editor, aber keinen neuen", () => {
    expect(searchOf("/contacts", { id: "k1", account: "a", book: "a:b", edit: true })).toEqual({
      id: "k1",
      account: "a",
      book: "a:b",
    });
    expect(searchOf("/contacts", { id: "new", book: "a:b", edit: true })).toEqual({ book: "a:b" });
    expect(searchOf("/contacts", { id: "new-group" })).toEqual({});
  });

  it("merkt sich die Unterhaltung im Chat, nicht Nachricht und Thread", () => {
    expect(searchOf("/chat", { channel: "c1", message: "m1", thread: "m1" })).toEqual({
      channel: "c1",
    });
    expect(searchOf("/chat", {})).toEqual({});
  });

  it("merkt sich Ordner und offene Mail, nicht den Composer", () => {
    expect(placeOf("/mail/a/f1", { email: "m1", unread: true, compose: "reply" })).toEqual({
      app: "/mail",
      to: "/mail/a/f1",
      search: { email: "m1", unread: true },
    });
    expect(searchOf("/mail/a/drafts", { email: "m1", compose: "draft" })).toEqual({});
  });

  it("lässt Mailsuche, Umleitungen und Apps ohne Stelle aus", () => {
    expect(placeOf("/mail/all/search", { q: "Angebot" })).toBeNull();
    expect(placeOf("/mail", {})).toBeNull();
    expect(placeOf("/settings", { section: "signature" })).toBeNull();
  });
});
