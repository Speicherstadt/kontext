import { describe, expect, it } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "./assignment";
import { type OverdueMail, overdueIn } from "./overdue";

const folders = { inbox: "in", sent: "out" };
const before = new Date("2026-12-07T12:00:00Z");
const mail = (id: string, change: Partial<OverdueMail> = {}): OverdueMail => ({
  id,
  mailboxIds: { in: true },
  keywords: {},
  receivedAt: "2026-12-01T09:00:00Z",
  ...change,
});
const later = { receivedAt: "2026-12-02T09:00:00Z" };
const done = { metadata: { [ASSIGNMENT_NAMESPACE]: { state: "done" } } };
const overdue = (...mails: OverdueMail[]) => overdueIn(mails, folders, before).map(({ id }) => id);

describe("überfällige Mails einer Unterhaltung", () => {
  it("sind die im Posteingang, die vor der Grenze kamen", () => {
    expect(overdue(mail("a"), mail("b", { receivedAt: "2026-12-07T12:00:00Z" }))).toEqual(["a"]);
    expect(overdue(mail("a", { mailboxIds: { archive: true } }))).toEqual([]);
  });

  it("nicht mehr, wenn sie beantwortet oder erledigt sind", () => {
    expect(overdue(mail("a", { keywords: { $answered: true } }))).toEqual([]);
    expect(overdue(mail("a", done))).toEqual([]);
  });

  it("nicht mehr, wenn das Team später geantwortet oder eine spätere erledigt hat", () => {
    expect(overdue(mail("a"), mail("b", { ...later, mailboxIds: { out: true } }))).toEqual([]);
    expect(overdue(mail("a"), mail("b", { ...later, keywords: { $answered: true } }))).toEqual([]);
    expect(overdue(mail("a"), mail("b", { ...later, ...done }))).toEqual([]);
  });

  it("wieder, wenn der Kunde nach der Antwort noch einmal schrieb", () => {
    expect(overdue(mail("a", { keywords: { $answered: true } }), mail("b", later))).toEqual(["b"]);
  });

  it("nicht: ein Entwurf als Antwort, eine eigene Mail im Posteingang", () => {
    const draft = mail("d", { ...later, mailboxIds: { drafts: true }, keywords: { $draft: true } });
    expect(overdue(mail("a"), draft)).toEqual(["a"]);
    expect(overdue(mail("a", { mailboxIds: { in: true, out: true } }))).toEqual([]);
    expect(overdue(mail("a", { keywords: { $draft: true } }))).toEqual([]);
  });

  it.each<[string, Partial<OverdueMail>]>([
    ["ein Newsletter mit List-Id", { "header:List-Id:asText": "News <news.example.org>" }],
    ["einer mit Abmeldelink", { "header:List-Unsubscribe:asURLs": ["https://example.org/u"] }],
    ["eine Abwesenheit", { "header:Auto-Submitted:asText": "auto-replied; x=y" }],
    ["ein Massenversand", { "header:Precedence:asText": " Bulk " }],
  ])("nicht: %s", (_, headers) => {
    expect(overdue(mail("a", headers))).toEqual([]);
  });

  it("aber eine Mail, die ausdrücklich nicht automatisch ist", () => {
    const headers = { "header:Auto-Submitted:asText": "no", "header:Precedence:asText": null };
    expect(overdue(mail("a", headers))).toEqual(["a"]);
  });
});
