/** Ein Anruf klingelt schon, da wählt Jonas „Bitte nicht stören“: Bei ihm hört es auf. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { PRESENCE_KEY, setPeople } from "@/features/presence/queries";
import { IncomingPhone } from "./incoming-phone";

vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas" }));
vi.mock("@/chat-core/use-chat-names", () => ({ useChatNames: () => ({ nameOf: String }) }));
vi.mock("@/features/calls/ringtone", () => ({ startRinging: () => () => undefined }));
vi.mock("./previous-call-note", () => ({ PreviousCallNote: () => null }));
vi.mock("./use-caller", () => ({
  useCallerName: () => ({ name: "Herr Lang", photo: null, contact: null, company: "" }),
  useCallerContext: () => ({ lastMail: null, nextEvent: null }),
}));
vi.mock("./queries", () => ({
  usePhone: () => ({
    online: true,
    ringPlan: null,
    calls: [
      {
        id: "c1",
        direction: "in",
        state: "ringing",
        remote: "+4972238",
        line: null,
        topic: null,
        door: false,
        member: null,
        members: ["jonas", "anna"],
        startedAt: new Date().toISOString(),
      },
    ],
  }),
}));

const NOBODY = { online: [], onMobile: [], onCall: [], statuses: [] };
beforeEach(() => void vi.stubGlobal("fetch", async () => Response.json(NOBODY)));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("hört auf zu klingeln, sobald man nicht gestört werden will", async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(PRESENCE_KEY, NOBODY);
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <IncomingPhone />
      </ToastProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByRole("dialog")).toBeTruthy();
  act(
    () =>
      void setPeople(queryClient, { statuses: [{ memberId: "jonas", mode: "dnd", until: null }] }),
  );
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
