import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useHeldMailsOf } from "./queries";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ request }) }));

afterEach(() => {
  cleanup();
  request.mockReset();
});

/** Die Antwort auf die drei Aufrufe von `heldMails`: Abfrage, Einreichungen, Mails. */
const answer = (held: { emailId: string; sendAt: string }[]) => [
  ["EmailSubmission/query", { ids: held.map((_, i) => `s${i}`) }, "q"],
  [
    "EmailSubmission/get",
    { list: held.map((h, i) => ({ id: `s${i}`, undoStatus: "pending", ...h })) },
    "g",
  ],
  ["Email/get", { list: held.map((h) => ({ id: h.emailId })) }, "e"],
];

const wrap = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

it("ordnet die Haltezeit je Konto und Mail zu, auch bei gleicher Mail-ID in zwei Konten", async () => {
  request.mockImplementation(async (calls: [string, { accountId: string }][]) =>
    calls[0]![1].accountId === "info"
      ? answer([{ emailId: "m1", sendAt: "2030-01-01T09:00:00Z" }])
      : answer([{ emailId: "m1", sendAt: "2030-02-02T10:00:00Z" }]),
  );
  const { result } = renderHook(() => useHeldMailsOf(["info", "jonas"]), { wrapper: wrap() });
  await waitFor(() => expect(result.current.size).toBe(2));
  expect(result.current.get("info/m1")).toBe("2030-01-01T09:00:00Z");
  expect(result.current.get("jonas/m1")).toBe("2030-02-02T10:00:00Z");
});

it("lässt ein Postfach, dessen Versand man nicht einsehen darf, ohne Hinweis und die anderen behalten ihn", async () => {
  request.mockImplementation(async (calls: [string, { accountId: string }][]) => {
    if (calls[0]![1].accountId === "info") throw new Error("forbidden");
    return answer([{ emailId: "m2", sendAt: "2030-03-03T08:00:00Z" }]);
  });
  const { result } = renderHook(() => useHeldMailsOf(["info", "jonas"]), { wrapper: wrap() });
  await waitFor(() => expect(result.current.get("jonas/m2")).toBe("2030-03-03T08:00:00Z"));
  expect(result.current.size).toBe(1);
});

it("hält die Zuordnung stabil, solange sich nichts ändert", async () => {
  request.mockResolvedValue(answer([{ emailId: "m1", sendAt: "2030-01-01T09:00:00Z" }]));
  const { result, rerender } = renderHook(() => useHeldMailsOf(["info"]), { wrapper: wrap() });
  await waitFor(() => expect(result.current.size).toBe(1));
  const before = result.current;
  rerender();
  expect(result.current).toBe(before);
});

it("fragt ohne Konten nichts ab und ist leer, ohne gehaltene Mails ebenso", async () => {
  const { result } = renderHook(() => useHeldMailsOf([]), { wrapper: wrap() });
  expect(result.current.size).toBe(0);
  request.mockResolvedValue(answer([]));
  const none = renderHook(() => useHeldMailsOf(["info"]), { wrapper: wrap() });
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(none.result.current.size).toBe(0);
});
