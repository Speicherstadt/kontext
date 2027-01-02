import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyStateChange } from "../live/use-push";
import type { CalendarRef } from "./queries";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call }) }));

const { useIsPublished, useOffersLinks } = await import("./calendar-links-queries");

const refused = (type: string) => ({ notCreated: { p: { type } } });
const calendar = (isOwner: boolean) => ({ accountId: "b", isOwner }) as CalendarRef;

const offered = (ref: CalendarRef, hook = useOffersLinks) => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => hook(ref), { wrapper }) };
};

const settled = (client: QueryClient) =>
  waitFor(() => {
    expect(call).toHaveBeenCalled();
    expect(client.isFetching()).toBe(0);
  });

describe("useOffersLinks", () => {
  beforeEach(() => {
    call.mockReset();
  });

  it("offers links on an own calendar where Stalwart only refuses the calendar", async () => {
    call.mockResolvedValue(refused("invalidProperties"));
    const { result } = offered(calendar(true));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("asks once per account, also after a change in it", async () => {
    call.mockResolvedValue(refused("invalidProperties"));
    const { client, result } = offered(calendar(true));
    await waitFor(() => expect(result.current).toBe(true));
    await act(async () => applyStateChange(client, { b: { CalendarEvent: "s2" } }));
    await settled(client);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("offers none without the rights", async () => {
    call.mockResolvedValue(refused("forbidden"));
    const { client, result } = offered(calendar(true));
    await settled(client);
    expect(result.current).toBe(false);
  });

  it("offers none when the question fails", async () => {
    call.mockRejectedValue(new Error("offline"));
    const { client, result } = offered(calendar(true));
    await settled(client);
    expect(result.current).toBe(false);
  });

  it("neither asks nor offers on a colleague's calendar", () => {
    call.mockResolvedValue(refused("invalidProperties"));
    const { client, result } = offered(calendar(false));
    expect(client.isFetching()).toBe(0);
    expect(call).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });
});

describe("useIsPublished", () => {
  const own = { accountId: "b", isOwner: true, calendar: { id: "c1" } } as CalendarRef;
  const link = { calendarId: "c1", createdAt: "2027-01-01T00:00:00Z", expiresAt: null };
  const published = (links: unknown[]) => {
    call.mockReset();
    call.mockImplementation(async (method: string) =>
      method === "x:CalendarLink/get" ? { list: links } : refused("invalidProperties"),
    );
    return offered(own, useIsPublished);
  };

  it("is true while a link to this calendar works", async () => {
    const { result } = published([link]);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("is false for an expired link and one to another calendar", async () => {
    const { result } = published([
      { ...link, expiresAt: "2020-01-01T00:00:00Z" },
      { ...link, calendarId: "c2" },
    ]);
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(false);
  });
});
