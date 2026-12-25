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
vi.mock("@/lib/event-when", () => ({
  eventWhen: ({ uid }: { uid: string }) => {
    if (uid === "broken") throw new Error("Inhalt aus der Mail");
    return "Donnerstag";
  },
}));
vi.mock("@/jmap/mail-invitations", () => ({
  findEventByUid: async () => null,
  parseInvitation: async (_client: unknown, _accountId: string, blobId: string) => ({
    id: "",
    uid: blobId,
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

const mail = (blobId: string) =>
  ({
    id: `mail-${blobId}`,
    attachments: [{ partId: "1", blobId, type: "text/calendar", name: null, size: 1 }],
  }) as unknown as EmailDetail;
const email = mail("b");

describe("InvitationBar", () => {
  it.each([
    ["accepted", "Sie haben zugesagt."],
    ["needs-action", "Noch nicht beantwortet"],
    [undefined, "Noch nicht beantwortet"],
    ["x-later", "Noch nicht beantwortet"],
    ["constructor", "Noch nicht beantwortet"],
    ["delegated", "Sie haben die Teilnahme delegiert."],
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

  it("lässt die Mail stehen, wenn sich die Einladung nicht zeichnen lässt, und zeigt die nächste", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const client = new QueryClient();
    const view = (shown: EmailDetail) => (
      <QueryClientProvider client={client}>
        <InvitationBar accountId="a" email={shown} />
        <p>Text der Mail</p>
      </QueryClientProvider>
    );
    const { rerender } = render(view(mail("broken")));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Die Einladung in dieser Mail lässt sich nicht anzeigen.");
    expect(screen.queryByText("Text der Mail")).not.toBeNull();
    // Der Fehler selbst steht nur in der Konsole.
    expect(document.body.textContent).not.toContain("Inhalt aus der Mail");
    expect(log.mock.calls.flat().map(String).join()).toContain("Inhalt aus der Mail");
    rerender(view(mail("b")));
    await screen.findByText("Abstimmung Elektro");
    expect(screen.queryByRole("alert")).toBeNull();
    log.mockRestore();
  });
});
