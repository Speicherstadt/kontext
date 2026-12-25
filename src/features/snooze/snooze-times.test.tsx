/** Die Zeit einer Wiedervorlage nach dem Zusammenlegen ihrer Unterhaltung (#735). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mailKey } from "@/lib/mail-id";
import { useSnoozes, useSnoozesOf } from "./queries";
import { SnoozeNotice } from "./snooze-notice";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

const until = "2026-12-28T07:00:00.000Z";
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() =>
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json({
      snoozes: url.includes("info") ? [{ accountId: "info", emailId: "caaaaaar", until }] : [],
    }),
  ),
);
afterEach(() => vi.unstubAllGlobals());

it("nennen Liste und Sammelordner auch unter der neuen Kennung, im selben Konto", async () => {
  for (const useTimes of [() => useSnoozes("info"), () => useSnoozesOf(["jonas", "info"])]) {
    const { result } = renderHook(useTimes, { wrapper });
    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(mailKey("info", "buaaaaar"))).toBe(until);
    expect(result.current.get(mailKey("jonas", "buaaaaar"))).toBeUndefined();
    expect(result.current.get(mailKey("info", "buaaaaas"))).toBeUndefined();
  }
});

it("zeigt die geöffnete Mail weiter mit „Jetzt zurückholen“", async () => {
  render(<SnoozeNotice accountId="info" emailId="buaaaaar" canChange />, { wrapper });
  expect(await screen.findByRole("button")).toBeTruthy();
});
