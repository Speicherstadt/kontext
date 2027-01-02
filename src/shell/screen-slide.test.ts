import { describe, expect, it } from "vitest";
import { areBeside, type Place, slideBetween } from "./screen-slide";

const at = (path: string): Place => {
  const { pathname, searchParams } = new URL(path, "https://kontext.test");
  return { pathname, search: Object.fromEntries(searchParams) };
};
const slide = (from: string, to: string) => slideBetween(at(from), at(to));

const INBOX = "/mail/a/inbox";

describe("slideBetween", () => {
  it.each([
    ["Liste → Mail", INBOX, `${INBOX}?email=1`],
    ["Liste → neue Mail", INBOX, `${INBOX}?compose=new`],
    ["Mail → Antwort", `${INBOX}?email=1`, `${INBOX}?email=1&compose=reply`],
    ["Ordner → Liste eines anderen Ordners", `${INBOX}?folders=true`, "/mail/all/sent"],
    ["Chats → Kanal", "/chat", "/chat?channel=c"],
    ["Kanal → Thread", "/chat?channel=c", "/chat?channel=c&thread=t"],
    ["Kontakte → Kontakt", "/contacts?book=b", "/contacts?book=b&id=1"],
    ["Kontakte → Zusammenführen", "/contacts", "/contacts?manage=cleanup"],
    ["Aufgaben → Aufgabe", "/tasks?show=today", "/tasks?show=today&task=1"],
    ["Einstellungen → Bereich", "/settings", "/settings?section=signature"],
    ["Verwaltung → Bereich", "/admin", "/admin?section=employees"],
    ["Startseite → Mail", "/start", `${INBOX}?email=1`],
  ])("%s von rechts, zurück von links", (_, from, to) => {
    expect(slide(from, to)).toBe("forward");
    expect(slide(to, from)).toBe("back");
  });

  it("die Ordner kommen von links", () => {
    expect(slide(INBOX, `${INBOX}?folders=true`)).toBe("back");
  });

  it.each([
    ["die nächste Mail", `${INBOX}?email=1`, `${INBOX}?email=2`],
    ["ein Filter der Liste", INBOX, `${INBOX}?unread=true`],
    ["die Suche", INBOX, "/mail/all/search?q=angebot"],
    ["der nächste Tag im Kalender", "/calendar", "/calendar?date=2026-12-24"],
    ["ein Termin als Dialog", "/calendar", "/calendar?event=1"],
    ["einen Kontakt bearbeiten", "/contacts?id=1", "/contacts?id=1&edit=true"],
  ])("steht still: %s", (_, from, to) => {
    expect(slide(from, to)).toBeUndefined();
  });

  it("steht beim Wechsel der App über die Leiste still, auch von den Ordnern aus", () => {
    expect(slide(INBOX, "/calendar")).toBeUndefined();
    expect(slide(`${INBOX}?folders=true`, "/chat")).toBeUndefined();
    expect(slide("/start", INBOX)).toBeUndefined();
  });
});

describe("areBeside", () => {
  const beside = (from: string, to: string) => areBeside(at(from), at(to));

  it("gilt nur für Mailliste und Ordner", () => {
    expect(beside(INBOX, `${INBOX}?folders=true`)).toBe(true);
    expect(beside(`${INBOX}?folders=true`, "/mail/all/sent")).toBe(true);
    expect(beside(`${INBOX}?email=1`, INBOX)).toBe(false);
    expect(beside(INBOX, `${INBOX}?compose=new`)).toBe(false);
    expect(beside(INBOX, "/start")).toBe(false);
  });
});
