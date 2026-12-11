import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExternalHintSection } from "./external-hint-section";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("saves the trusted domains the Firmenverwaltung types, and only those (#448)", async () => {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}${init?.body ? ` ${init.body}` : ""}`);
      const body =
        method === "GET"
          ? { enabled: true, partners: ["partner.de"], trusted: ["alt.de"], domains: ["firma.de"] }
          : { trusted: ["alt.de", "schmitt.de"] };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExternalHintSection />
    </QueryClientProvider>,
  );
  const field = await screen.findByLabelText("Vertrauenswürdige Domains");
  fireEvent.change(field, { target: { value: "alt.de\nSchmitt.de" } });
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
  await waitFor(() =>
    expect(calls.filter((call) => !call.startsWith("GET"))).toEqual([
      'PUT /api/company/external-hint/trusted {"domains":["alt.de","schmitt.de"]}',
    ]),
  );
});
