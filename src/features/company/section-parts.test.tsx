/** Räume, Umzüge und Protokoll laden eigene Teile: Scheitert nur einer, steht das da. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import { AuditSection } from "./audit-section";
import { MigrationSection } from "./migration-section";
import { ResourcesSection } from "./resources-section";

vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession: vi.fn() }) }));

const FIRMA = { selfId: "jonas", employees: [], mailboxes: [], domains: [] };
const count = { total: 0, imported: 0, skipped: 0, failed: 0 };
const JOB = {
  id: "job",
  accountId: "anna",
  accountEmail: "anna@firma.de",
  fileName: "geheim.pst",
  size: 1,
  status: "done",
  progress: { mails: count, contacts: count, events: count },
};
const SYNC = {
  id: "sync",
  accountId: "anna",
  accountEmail: "geheim@firma.de",
  provider: "gmx",
  login: "geheim@gmx.test",
  status: "finished",
  counts: count,
  lastRunAt: "2026-12-01T10:00:00.000Z",
};
const ROOM = {
  id: "raum",
  description: "geheimer Raum",
  email: "raum@firma.de",
  kind: "room",
  booking: { mode: "manual" },
};
const ANNA = { id: "anna", name: "geheime Anna", email: "anna@firma.de" };
const ENTRY = {
  id: 1,
  at: "2026-12-01T10:00:00.000Z",
  actor: ANNA,
  action: "settings.legalFooter",
  targets: [],
  details: [],
};

const FULL: Record<string, unknown> = {
  "": FIRMA,
  "/resources": { resources: [ROOM] },
  "/migrations": [JOB],
  "/syncs": [SYNC],
  "/audit": { entries: [ENTRY], next: null },
  "/audit/setup": { days: 365, parties: [ANNA] },
};

const badGateway = () => new Response("", { status: 502 });
const denied = () => Response.json({ error: "Keine Berechtigung" }, { status: 403 });

/** Jeder Teil antwortet, außer `failing`. */
const serve = (failing: Record<string, () => Response>) =>
  vi.stubGlobal("fetch", async (url: string) => {
    const path = new URL(url, "http://kontext.test").pathname.replace("/api/company", "");
    if (failing[path]) return failing[path]();
    return path in FULL ? Response.json(FULL[path]) : new Response("", { status: 404 });
  });

const show = (Section: () => React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Section />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return client;
};

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const text = () => document.body.textContent ?? "";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each([
  ["Räume", "/resources", ResourcesSection],
  ["Umzüge", "/migrations", MigrationSection],
  ["Umzüge aus alten Postfächern", "/syncs", MigrationSection],
  ["Protokoll", "/audit", AuditSection],
  ["Personen im Protokoll", "/audit/setup", AuditSection],
])("%s", (_, path, Section) => {
  it("nennt den Fehler, statt zu sagen, es gebe nichts", async () => {
    serve({ [path]: badGateway });
    show(Section);
    expect(await screen.findByText(m.common_error({ message: "502" }))).toBeTruthy();
    for (const empty of [m.company_no_resources(), m.company_none(), m.audit_empty()])
      expect(text()).not.toContain(empty);
  });

  it("lässt den letzten Stand stehen, wenn es später nicht neu lädt", async () => {
    serve({});
    const client = show(Section);
    await waitFor(() => expect(text()).toContain("geheim"));
    await settle();
    serve({ [path]: badGateway });
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(text()).toContain("502"));
    expect(text()).toContain("geheim");
  });

  it("nimmt bei fehlendem Recht weg, was schon da stand", async () => {
    serve({});
    const client = show(Section);
    await waitFor(() => expect(text()).toContain("geheim"));
    await settle();
    serve({ [path]: denied });
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(text()).toContain(m.company_forbidden()));
    await waitFor(() => expect(text()).not.toContain("geheim"));
  });
});

it("holt mit „Neu laden“ nach, was fehlte", async () => {
  serve({ "/resources": badGateway });
  show(ResourcesSection);
  const reload = await screen.findByRole("button", { name: m.pwa_reload() });
  serve({});
  fireEvent.click(reload);
  expect(await screen.findByText(/geheimer Raum/)).toBeTruthy();
});
