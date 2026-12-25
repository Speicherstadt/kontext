/** Das neue SCIM-Token gibt es nur einmal: Es bleibt sichtbar, auch wenn danach etwas nicht lädt. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import { SsoSection } from "./sso-section";

const { fetchSession } = vi.hoisted(() => ({ fetchSession: vi.fn() }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession }) }));

const VIEW = {
  enterprise: true,
  known: true,
  redirectUri: "https://kontext.example/api/sso",
  scimUrl: "https://kontext.example/scim/v2",
  directory: null,
  client: null,
  domains: [],
  scimKey: null,
};

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <SsoSection />
      </ToastProvider>
    </QueryClientProvider>,
  );

/** Kontext, das nach dem Anlegen des Tokens die Ansicht mit `reload` beantwortet. */
const showWith = (reload: () => Response) => {
  const views = [() => Response.json(VIEW)];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("/edition")) return Response.json({ edition: "enterprise" });
    if (url.endsWith("/scim-token"))
      return Response.json({ secret: "API_neu", canDelete: true, oldKept: "Keine Antwort" });
    return (views.shift() ?? reload)();
  });
  show();
};

const createToken = async () =>
  fireEvent.click(await screen.findByRole("button", { name: m.company_scim_token_create() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("zeigt das neue SCIM-Token, wenn die Ansicht danach nicht neu lädt", async () => {
  fetchSession.mockResolvedValue({ accounts: {} });
  showWith(() => Response.json({ error: "Stalwart antwortet nicht" }, { status: 500 }));
  await createToken();
  expect((await screen.findByTestId("scim-token")).textContent).toBe("API_neu");
  expect(screen.getByRole("alert").textContent).toContain("Keine Antwort");
});

it("zeigt das neue SCIM-Token, wenn die JMAP-Sitzung danach nicht neu lädt", async () => {
  fetchSession.mockRejectedValue(new Error("Server antwortet nicht (502)"));
  showWith(() => Response.json(VIEW));
  await createToken();
  expect((await screen.findByTestId("scim-token")).textContent).toBe("API_neu");
});

it("zeigt statt der Karten einen Hinweis, wenn die Ansicht nie geladen hat", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/edition")
      ? Response.json({ edition: "enterprise" })
      : Response.json({ error: "Kein Zugriff" }, { status: 403 }),
  );
  show();
  expect(await screen.findByText(m.company_forbidden())).toBeTruthy();
});

it("behält das neue SCIM-Token, wenn der ganze Server danach nicht antwortet", async () => {
  fetchSession.mockRejectedValue(new Error("Server antwortet nicht (502)"));
  const seen = new Set<string>();
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("/scim-token"))
      return Response.json({ secret: "API_neu", canDelete: true, oldKept: null });
    if (seen.has(url)) return new Response("Bad Gateway", { status: 502 });
    seen.add(url);
    return Response.json(url.endsWith("/edition") ? { edition: "enterprise" } : VIEW);
  });
  show();
  await createToken();
  await screen.findByTestId("scim-token");
  // Es darf nicht nur kurz aufblitzen: warten, bis auch die gescheiterten Antworten angekommen sind.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(screen.queryByTestId("scim-token")?.textContent).toBe("API_neu");
});

it("sagt, dass die Angaben veraltet sein können, bis die Ansicht wieder lädt", async () => {
  fetchSession.mockResolvedValue({ accounts: {} });
  const reloads = [
    () => Response.json({ error: "Stalwart antwortet nicht" }, { status: 500 }),
    () => Response.json(VIEW),
  ];
  showWith(() => reloads.shift()!());
  await createToken();
  expect((await screen.findByRole("status")).textContent).toContain("Stalwart antwortet nicht");
  fireEvent.click(screen.getByRole("button", { name: m.pwa_reload() }));
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(screen.getByTestId("scim-token").textContent).toBe("API_neu");
});

it("bleibt nicht leer, wenn der Server schon beim ersten Mal nicht antwortet", async () => {
  vi.stubGlobal("fetch", async () => new Response("Bad Gateway", { status: 502 }));
  show();
  expect(await screen.findByTestId("sso-enterprise-only")).toBeTruthy();
});
