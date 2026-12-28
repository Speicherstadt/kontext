/** Mit echtem Cache und echter Verbindung: ohne Netz geöffnet, dann ist es wieder da. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { readingOffline } from "@/lib/reading-offline";
import { watchConnection } from "@/offline/connection";

const stub = vi.hoisted(() => ({
  server: null as unknown,
  actions: { setSeen: vi.fn(async () => undefined), setCategory: vi.fn(async () => undefined) },
}));
vi.mock("@/components/restored-place", () => ({ useRestored: () => false }));
vi.mock("@/mail-core/actions", () => ({ useEmailActions: () => stub.actions }));
vi.mock("@/auth/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/auth/auth")>()),
  useClient: () => ({}),
}));
vi.mock("@/jmap/mail", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/jmap/mail")>()),
  getEmail: async () => stub.server,
}));

import { useMarkRead } from "./mail-parts";
import { useEmail } from "./queries";

const inbox = { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox;
/** Wie MessageView. */
const Open = () => {
  const { data: email, isFetching } = useEmail("a", "m1");
  useMarkRead("a", inbox, email, { loading: isFetching });
  return <p>{email?.keywords.$seen ? "gelesen" : "ungelesen"}</p>;
};

afterEach(() => {
  cleanup();
  readingOffline.set(false);
});

it("liest eine ohne Netz geöffnete Mail, die nur auf dem Gerät noch als gelesen stand", async () => {
  // Am Rechner als ungelesen markiert, während das Handy kein Netz hatte.
  stub.server = { id: "m1", keywords: {} };
  const queryClient = new QueryClient({
    // Wie main.tsx.
    defaultOptions: {
      queries: {
        staleTime: () => (readingOffline.get() ? Number.POSITIVE_INFINITY : 30_000),
        refetchOnMount: () => !readingOffline.get(),
        networkMode: "always",
      },
    },
  });
  queryClient.setQueryData(["a", "email", "m1"], { id: "m1", keywords: { $seen: true } });
  readingOffline.set(true);
  const connection = watchConnection({
    queryClient,
    copy: { read: async () => [] },
    own: "s1",
    ask: async () => "signed-in",
    session: () => "s1",
    fetchSession: () => new Promise((_, reject) => setTimeout(() => reject(new Error("x")), 20)),
    onSignedOut: vi.fn(),
    onOtherSession: vi.fn(),
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <Open />
    </QueryClientProvider>,
  );
  expect(view.container.textContent).toBe("gelesen");
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(view.container.textContent).toBe("ungelesen"));
  connection.stop();
  await waitFor(() => expect(stub.actions.setSeen).toHaveBeenCalledWith(["m1"], true));
});
