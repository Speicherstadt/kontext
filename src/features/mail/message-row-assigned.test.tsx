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
  return { marked: container.querySelector(".bg-mine-fill") !== null };
};

afterEach(cleanup);

describe("Zuweisung in der Zeile", () => {
  it("nennt mich hervorgehoben hinter dem Absender", () => {
    expect(renderRow(assignedTo("jonas")).marked).toBe(true);
    expect(screen.getByRole("link").textContent).toMatch(/^Ungelesen, Thomas LangJonas/);
  });

  it("nennt Kollegen, ohne sie hervorzuheben", () => {
    expect(renderRow(assignedTo("anna")).marked).toBe(false);
    expect(screen.getByText("Zugewiesen an Anna Weber")).toBeTruthy();
  });

  it("hebt nicht mehr hervor, was erledigt ist", () => {
    expect(renderRow(assignedTo("jonas", "done")).marked).toBe(false);
  });

  it("trägt keine Marke, wo alle Zeilen mir zugewiesen sind", () => {
    expect(renderRow(assignedTo("jonas"), { allMine: true }).marked).toBe(false);
    expect(screen.queryByText(/Zugewiesen an/)).toBeNull();
  });

  it("zeigt im eigenen Postfach nichts davon", () => {
    expect(renderRow(assignedTo("jonas"), { shared: false }).marked).toBe(false);
    expect(screen.queryByText(/Zugewiesen an/)).toBeNull();
  });
});
