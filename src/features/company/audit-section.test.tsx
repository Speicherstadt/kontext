import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AuditEntry, AuditPage } from "../../../server/company/audit-actions";
import { AuditSection } from "./audit-section";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => async () => true }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
// Radix öffnet seine Liste in jsdom nicht; die Auswahl selbst prüft hier niemand.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    options,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    options: { value: string; label: string }[];
  }) => (
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const party = { id: "1", name: "Jonas Weber", email: "jonas@firma.de" };
const pageOf = (first: number, next: number | null): AuditPage => ({
  entries: Array.from(
    { length: 50 },
    (_, index): AuditEntry => ({
      id: first - index,
      at: "2026-12-01T10:00:00.000Z",
      actor: party,
      action: "settings.legalFooter",
      targets: [],
      details: [],
    }),
  ),
  next,
});

/** Die Antworten des Servers je Pfad; `audit` beantwortet die Liste. */
const serve = (audit: (query: URLSearchParams) => Promise<AuditPage>, days = 365) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      const url = new URL(path, "http://kontext.test");
      const body = url.pathname.endsWith("/audit/setup")
        ? { days, parties: [party] }
        : url.pathname.endsWith("/audit")
          ? await audit(url.searchParams)
          : {};
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );

const show = (client: QueryClient) =>
  render(
    <QueryClientProvider client={client}>
      <AuditSection />
    </QueryClientProvider>,
  );

it("lässt den Fokus beim Filter, wenn die nächste Seite erst nach dem Wechsel kommt", async () => {
  const late = Promise.withResolvers<AuditPage>();
  serve(async (query) => (query.get("before") ? late.promise : pageOf(200, 151)));
  show(new QueryClient());
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(50));
  fireEvent.click(screen.getByRole("button", { name: "Weitere anzeigen" }));

  const area = screen.getByLabelText<HTMLSelectElement>("Art");
  area.focus();
  fireEvent.change(area, { target: { value: "phone" } });
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(50));
  await act(async () => late.resolve(pageOf(150, null)));
  fireEvent.change(area, { target: { value: "" } });
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(100));
  expect(document.activeElement).toBe(area);
});

it("zeigt die Aufbewahrung vom Server, wenn sie inzwischen anders ist als beim letzten Öffnen", async () => {
  serve(async () => pageOf(50, null), 90);
  const client = new QueryClient();
  client.setQueryData(["company", "audit", "setup"], { days: 365, parties: [party] });
  show(client);
  const keep = await screen.findByLabelText<HTMLSelectElement>("Einträge aufbewahren");
  await waitFor(() =>
    expect(client.getQueryData(["company", "audit", "setup"])).toMatchObject({ days: 90 }),
  );
  await waitFor(() => expect(keep.value).toBe("90"));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Speichern" }).disabled).toBe(true);
});
