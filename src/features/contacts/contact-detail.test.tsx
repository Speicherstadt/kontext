import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Contact } from "@/contacts-core/queries";
import { ContactDetail } from "./contact-detail";

// Das Array im Cache der Query, das auch andere Ansichten lesen: der spätere Termin zuerst.
const cached = vi.hoisted(() => [
  { id: "2", title: "Abnahme Bad", start: "2026-11-20T15:00:00", utcStart: "2026-11-20T14:00:00Z" },
  { id: "1", title: "Aufmaß", start: "2026-11-07T09:00:00", utcStart: "2026-11-07T08:00:00Z" },
]);
vi.mock("../calendar/queries", () => ({ useEventsWith: () => ({ data: cached }) }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: undefined }) }));
vi.mock("../phone/phone-page", () => ({ usePhoneDial: () => ({ available: false }) }));
vi.mock("./contact-calls", () => ({ ContactCalls: () => null }));
vi.mock("./contact-tasks", () => ({ ContactTasks: () => null }));
vi.mock("./contact-documents", () => ({ ContactDocuments: () => null }));
vi.mock("./contact-facts", () => ({ ContactFacts: () => null, Field: () => null }));
vi.mock("./move-menu", () => ({ MoveMenu: () => null }));
// Ein Link ohne Router: wohin er führt, prüft die E2E.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: Record<string, unknown>) => <span>{children as never}</span>,
}));

afterEach(cleanup);

describe("ContactDetail", () => {
  it("zeigt die Termine der Zeit nach und lässt das Array der Query, wie es ist", () => {
    const card = {
      id: "c",
      accountId: "a",
      addressBookIds: { b: true },
      name: { full: "Petra Keller" },
      emails: { e: { address: "petra@keller.test" } },
    } as unknown as Contact;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ContactDetail card={card} books={[]} groups={[]} />
      </QueryClientProvider>,
    );
    const titles = screen.getAllByText(/^(Aufmaß|Abnahme Bad)$/).map((title) => title.textContent);
    expect(titles).toEqual(["Aufmaß", "Abnahme Bad"]);
    expect(cached.map((event) => event.id)).toEqual(["2", "1"]);
  });
});
