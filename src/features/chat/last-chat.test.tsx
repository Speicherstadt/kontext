import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppSearch, useRememberChat } from "./last-chat";

const chat = vi.hoisted(() => ({ channels: [{ id: "c1" }, { id: "c2" }] }));
vi.mock("@/chat-core/queries", () => ({ useChannels: () => chat }));

afterEach(cleanup);

/** Die Chat-Seite mit dieser Unterhaltung, danach verlassen. */
const visit = (channelId?: string) => renderHook(() => useRememberChat(channelId)).unmount();

const searchOf = (to: string) => renderHook(() => useAppSearch()).result.current(to);

describe("Die zuletzt offene Unterhaltung", () => {
  it("gibt „Chat“ die zuletzt offene mit, den anderen Apps nichts", () => {
    visit("c1");
    visit("c2");
    expect(searchOf("/chat")).toEqual({ channel: "c2" });
    expect(searchOf("/mail")).toEqual({});
  });

  it("führt zur Liste, wenn zuletzt die Liste offen war", () => {
    visit("c1");
    visit();
    expect(searchOf("/chat")).toEqual({});
  });

  it("führt zur Liste, wenn es die Unterhaltung nicht mehr gibt", () => {
    visit("weg");
    expect(searchOf("/chat")).toEqual({});
  });

  it("merkt sich auch den Assistenten, der kein Kanal ist", () => {
    visit("assistant");
    expect(searchOf("/chat")).toEqual({ channel: "assistant" });
  });
});
