import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { InvitationBar } from "./invitation-bar";

const state = vi.hoisted(() => ({ status: undefined as string | undefined }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/calendar/queries", () => ({ useCalendarRefs: () => ({ calendars: [] }) }));
vi.mock("./queries", () => ({ useIdentities: () => ({ data: [{ email: "jonas@weber.test" }] }) }));
vi.mock("@/jmap/mail-invitations", () => ({
  findEventByUid: async () => null,
  parseInvitation: async () => ({
    id: "",
    uid: "u1",
    method: "request",
    calendarIds: {},
    title: "Abstimmung Elektro",
    start: "2026-11-05T10:00:00",
    organizerCalendarAddress: "mailto:petra@keller.test",
    participants: {
      j: { calendarAddress: "mailto:jonas@weber.test", participationStatus: state.status },
    },
  }),
}));

afterEach(cleanup);

const email = {
  attachments: [{ partId: "1", blobId: "b", type: "text/calendar", name: null, size: 1 }],
} as unknown as EmailDetail;

describe("InvitationBar", () => {
  it.each([
    ["accepted", "Du hast zugesagt."],
    ["needs-action", "Noch nicht beantwortet"],
    [undefined, "Noch nicht beantwortet"],
    ["x-later", "Noch nicht beantwortet"],
    ["constructor", "Noch nicht beantwortet"],
    ["delegated", "Du hast die Teilnahme delegiert."],
  ])("nennt den eigenen Status „%s“ in Worten", async (status, text) => {
    state.status = status;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationBar accountId="a" email={email} />
      </QueryClientProvider>,
    );
    await screen.findByText("Abstimmung Elektro");
    expect(screen.queryByText(text)).not.toBeNull();
  });
});
