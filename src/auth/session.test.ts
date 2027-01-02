import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { Session } from "@/jmap/client";
import { applySession } from "./session";

const sessionOf = (...ids: string[]) =>
  ({ state: ids.join(), accounts: Object.fromEntries(ids.map((id) => [id, {}])) }) as Session;

describe("applySession", () => {
  it("forgets what was loaded of an account no longer shared, and keeps the rest", () => {
    const queryClient = new QueryClient();
    applySession(queryClient, sessionOf("max", "sandra"));
    queryClient.setQueryData(["max", "mailboxes"], ["Posteingang"]);
    queryClient.setQueryData(["sandra", "mailboxes"], ["Posteingang"]);
    queryClient.setQueryData(["sandra", "emails", "inbox"], ["Angebot"]);
    queryClient.setQueryData(["sender-history", "sandra", "kunde@w.test"], true);
    queryClient.setQueryData(["tasks", "linked-mails", [["sandra", ["m1"]]]], ["Angebot"]);
    applySession(queryClient, sessionOf("max"));
    expect(queryClient.getQueryData(["session"])).toEqual(sessionOf("max"));
    expect(queryClient.getQueryData(["max", "mailboxes"])).toEqual(["Posteingang"]);
    const keys = queryClient.getQueryCache().getAll();
    expect(keys.filter(({ queryKey }) => JSON.stringify(queryKey).includes("sandra"))).toEqual([]);
  });

  // Ids zählen je Konto (RFC 8620 §1.2), und Stalwart zählt überall ab „a“, „b“, …
  it("keeps what lies in the own account under an id the gone account also has", () => {
    const queryClient = new QueryClient();
    applySession(queryClient, sessionOf("c", "b"));
    const own = [
      ["c", "contacts", "b"],
      ["c", "events", "b", "2026-12-01", "2026-12-31"],
      ["c", "email", "b"],
    ];
    for (const key of own) queryClient.setQueryData(key, ["eigenes"]);
    queryClient.setQueryData(["b", "contacts", "c"], ["fremdes"]);
    applySession(queryClient, sessionOf("c"));
    expect(own.map((key) => queryClient.getQueryData(key))).toEqual(own.map(() => ["eigenes"]));
    expect(queryClient.getQueryData(["b", "contacts", "c"])).toBeUndefined();
  });

  // Belegte Zeiten nennt Stalwart nur aus Kalendern, die man lesen darf (src/jmap/availability.ts).
  it("forgets the busy times of the gone account, asked for in the own one", () => {
    const queryClient = new QueryClient();
    applySession(queryClient, sessionOf("max", "sandra"));
    const busyOf = (...people: string[]) => ["max", "availability", people, 0, 1];
    queryClient.setQueryData(busyOf("max", "sandra"), { sandra: [{ start: 0, end: 1 }] });
    queryClient.setQueryData(busyOf("max", "anna"), { anna: [] });
    applySession(queryClient, sessionOf("max"));
    expect(queryClient.getQueryData(busyOf("max", "sandra"))).toBeUndefined();
    expect(queryClient.getQueryData(busyOf("max", "anna"))).toEqual({ anna: [] });
  });

  it("asks for the people and what Kontext keeps per mailbox again", () => {
    const queryClient = new QueryClient();
    const perMailbox = ["categories", "snippets"];
    for (const kind of perMailbox) queryClient.setQueryData([kind], []);
    queryClient.setQueryData(["documents", "mailboxes"], []);
    queryClient.setQueryData(["tasks"], []);
    queryClient.setQueryData(["max", "principals"], []);
    queryClient.setQueryData(["max", "emails", "inbox"], []);
    applySession(queryClient, sessionOf("max", "sandra"));
    const stale = (key: string[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(["tasks"])).toBe(true);
    expect(perMailbox.map((kind) => stale([kind]))).toEqual([true, true]);
    expect(stale(["documents", "mailboxes"])).toBe(true);
    expect(stale(["max", "principals"])).toBe(true);
    expect(stale(["max", "emails", "inbox"])).toBe(false);
  });
});
