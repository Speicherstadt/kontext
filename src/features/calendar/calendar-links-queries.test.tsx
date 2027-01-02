import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarRef } from "./queries";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call }) }));

const { useOffersLinks } = await import("./calendar-links-queries");

const refused = (type: string) => ({ notCreated: { p: { type } } });
const calendar = (isOwner: boolean) => ({ accountId: "b", isOwner }) as CalendarRef;

const offered = (ref: CalendarRef) => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useOffersLinks(ref), { wrapper }) };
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
