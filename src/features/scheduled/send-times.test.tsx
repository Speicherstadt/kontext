/** Sendezeiten nach dem Zusammenlegen einer Unterhaltung (#726), aus Kontext und aus Stalwart. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mailKey } from "@/lib/mail-id";
import { useHeldMailsOf } from "../mail/queries";
import { useSendTimes } from "./queries";

const sendAt = "2026-12-28T07:00:00.000Z";
const held = { id: "s1", emailId: "caaaaaar", sendAt, undoStatus: "pending" };
vi.mock("@/auth/auth", () => ({
  useClient: () => ({
    request: async () => [
      ["EmailSubmission/query", { ids: ["s1"] }, "q"],
      ["EmailSubmission/get", { list: [held] }, "g"],
      ["Email/get", { list: [], notFound: ["caaaaaar"] }, "e"],
    ],
  }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

afterEach(() => vi.unstubAllGlobals());

it("nennen die Mail auch unter ihrer neuen Kennung, im selben Konto", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ scheduled: [{ accountId: "info", emailId: "caaaaaar", sendAt }] }),
  );
  for (const useTimes of [useSendTimes, useHeldMailsOf]) {
    const { result } = renderHook(() => useTimes(["info"]), { wrapper });
    await waitFor(() => expect(result.current.size).toBe(1));
    expect(result.current.get(mailKey("info", "buaaaaar"))).toBe(sendAt);
    expect(result.current.get(mailKey("jonas", "buaaaaar"))).toBeUndefined();
    expect(result.current.get(mailKey("info", "buaaaaas"))).toBeUndefined();
  }
});
