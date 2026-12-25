/** Die Zeile hebt hervor, was mir zugewiesen ist, außer wo alle Zeilen meine sind. */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { MessageRow } from "./message-row";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/mail">{children}</a>,
  useParams: () => ({ accountId: "info" }),
}));
vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "jonas" }));
vi.mock("@/directory/queries", () => ({
  useColleagueNames: () => [],
  usePrincipals: () => ({
    data: [
      { id: "jonas", type: "individual", description: "Jonas Weber" },
      { id: "anna", type: "individual", description: "Anna Weber" },
    ],
  }),
}));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/mail-core/external-hint", () => ({
  useInsideDomains: () => null,
  useShieldedDomains: () => [],
  useTrustedDomains: () => [],
  useCompanyDomains: () => [],
}));
vi.mock("@/mail-core/opened-mails", () => ({
  useShownSubject: (email: { subject: string | null }) => email.subject,
  useOpenedPreview: () => undefined,
}));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => ({}) }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("../categories/queries", () => ({ useCategoryMap: () => ({}) }));
vi.mock("../tasks/queries", () => ({ useTasks: () => ({ tasks: [] }) }));

const assignedTo = (assignee: string, state?: string): EmailSummary => ({
  id: "e1",
  threadId: "t1",
  mailboxIds: { inbox: true },
  keywords: {},
  from: [{ name: "Thomas Lang", email: "t.lang@example.test" }],
  to: null,
  subject: "Anfrage",
  receivedAt: "2026-10-28T09:00:00Z",
  preview: "Hallo",
  hasAttachment: false,
  size: 100,
  metadata: { [ASSIGNMENT_NAMESPACE]: { assignee, state } },
});

const renderRow = (email: EmailSummary, { shared = true, allMine = false } = {}) => {
  const { container } = render(
    <MessageRow
      row={{ email }}
      active={false}
      showRecipient={false}
      isDraft={false}
      drag={undefined}
      selecting={false}
      selected={false}
      onPick={() => undefined}
      onOpen={() => undefined}
      shared={shared}
      allMine={allMine}
      photoOf={() => undefined}
      onSwipe={() => undefined}
      menu={null}
    />,
  );
  const tint = container.querySelector('[class*="from-mine"]');
  return { tinted: tint !== null, tint };
};

afterEach(cleanup);

describe("Zuweisung in der Zeile", () => {
  it("tönt den Rand und nennt mich hinter dem Absender", () => {
    expect(renderRow(assignedTo("jonas")).tinted).toBe(true);
    expect(screen.getByRole("link").textContent).toMatch(/^Ungelesen, Thomas LangJonas/);
  });

  it("lässt Klicks durch die Tönung, sie reicht über den Anfang des Links", () => {
    expect(renderRow(assignedTo("jonas")).tint?.className).toContain("pointer-events-none");
  });

  it("nennt Kollegen ohne getönten Rand", () => {
    expect(renderRow(assignedTo("anna")).tinted).toBe(false);
    expect(screen.getByText("Zugewiesen an Anna Weber")).toBeTruthy();
  });

  it("tönt nicht mehr, was erledigt ist", () => {
    expect(renderRow(assignedTo("jonas", "done")).tinted).toBe(false);
  });

  it("trägt keine Marke, wo alle Zeilen mir zugewiesen sind", () => {
    expect(renderRow(assignedTo("jonas"), { allMine: true }).tinted).toBe(false);
    expect(screen.queryByText(/Zugewiesen an/)).toBeNull();
  });

  it("zeigt im eigenen Postfach nichts davon", () => {
    expect(renderRow(assignedTo("jonas"), { shared: false }).tinted).toBe(false);
    expect(screen.queryByText(/Zugewiesen an/)).toBeNull();
  });
});
