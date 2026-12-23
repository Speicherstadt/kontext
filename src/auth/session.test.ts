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
    queryClient.setQueryData(["first-contact", "sandra", "kunde@w.test"], true);
    applySession(queryClient, sessionOf("max"));
    expect(queryClient.getQueryData(["session"])).toEqual(sessionOf("max"));
    expect(queryClient.getQueryData(["max", "mailboxes"])).toEqual(["Posteingang"]);
    const keys = queryClient.getQueryCache().getAll();
    expect(keys.filter(({ queryKey }) => queryKey.includes("sandra"))).toEqual([]);
  });

  it("asks for the tasks and the people again", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["tasks"], []);
    queryClient.setQueryData(["max", "principals"], []);
    queryClient.setQueryData(["max", "emails", "inbox"], []);
    applySession(queryClient, sessionOf("max", "sandra"));
    const stale = (key: string[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(["tasks"])).toBe(true);
    expect(stale(["max", "principals"])).toBe(true);
    expect(stale(["max", "emails", "inbox"])).toBe(false);
  });
});
