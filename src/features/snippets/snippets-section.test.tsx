import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import type { Snippet } from "./queries";
import { SnippetsSection } from "./snippets-section";

vi.mock("@/mail-core/accounts", () => ({
  useMailAccounts: () => [{ id: "info", name: "info@", isPersonal: false, isReadOnly: false }],
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const snippet = (id: string, title: string): Snippet => ({
  id,
  accountId: "info",
  title,
  body: `Text von ${title}`,
  createdBy: "jonas",
  updatedAt: "",
});

/** Die Einstellungen mit diesen Textbausteinen; `reload` holt den neuen Stand vom Server. */
const setup = async (start: Snippet[]) => {
  const server = { snippets: start };
  vi.stubGlobal("fetch", async (_url: string, { method }: RequestInit) =>
    method === "GET"
      ? Response.json({ snippets: server.snippets })
      : Response.json({ error: "Unbekannter Textbaustein" }, { status: 404 }),
  );
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <SnippetsSection />
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  await screen.findByText(start[0]!.title);
  return {
    reload: async (snippets: Snippet[]) => {
      server.snippets = snippets;
      await act(() => queryClient.invalidateQueries({ queryKey: ["snippets"] }));
    },
  };
};

const edit = (title: string) =>
  fireEvent.click(screen.getByRole("button", { name: `${title} bearbeiten` }));
const titleField = () => screen.getByLabelText<HTMLInputElement>("Titel");

describe("SnippetsSection, während andere etwas ändern", () => {
  it("lässt das offene Formular stehen, wenn jemand denselben Textbaustein ändert", async () => {
    const { reload } = await setup([snippet("s1", "Termin")]);
    edit("Termin");
    fireEvent.change(titleField(), { target: { value: "Mein Titel" } });
    await reload([snippet("s1", "Von Anna"), snippet("s2", "Neu von Anna")]);
    expect(await screen.findByText("Neu von Anna")).toBeTruthy();
    expect(titleField().value).toBe("Mein Titel");
  });

  it("behält das offene Formular, wenn jemand den Textbaustein löscht, und sagt es beim Speichern", async () => {
    const { reload } = await setup([snippet("s1", "Termin"), snippet("s2", "Angebot")]);
    edit("Termin");
    fireEvent.change(titleField(), { target: { value: "Mein Titel" } });
    await reload([]);
    await waitFor(() => expect(screen.queryByText("Angebot")).toBeNull());
    expect(titleField().value).toBe("Mein Titel");
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(await screen.findByText(/Unbekannter Textbaustein/)).toBeTruthy();
    expect(titleField().value).toBe("Mein Titel");
    // Abbrechen: Jetzt ist er auch hier weg.
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByText("Termin")).toBeNull();
  });
});
