import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { ArchivedItem } from "./api";
import { DeletedItemsList } from "./deleted-items-list";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: toast }) }));
vi.mock("@/company-core/edition", () => ({ useStalwartEdition: () => "enterprise" }));

const item = (title: string): ArchivedItem => ({
  id: title,
  accountId: "a",
  kind: "Email",
  title,
  from: null,
  date: null,
  size: null,
  archivedAt: "2026-12-01T08:00:00Z",
  archivedUntil: "2026-12-31T08:00:00Z",
  restorable: true,
});

/** Der Server mit zwei Elementen; `fails`: Er lehnt das Löschen ab. */
const startServer = ({ fails = false } = {}) => {
  const state = { items: [item("Angebot"), item("Rechnung")], destroyed: [] as string[] };
  vi.stubGlobal("fetch", async (path: string, { method, body }: RequestInit) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (method === "POST" && fails) return Response.json({ error: "gesperrt" }, { status: 500 });
    if (method === "POST" && path.endsWith("/destroy")) {
      const { ids } = JSON.parse(String(body)) as { ids: string[] };
      state.destroyed.push(...ids);
      state.items = state.items.filter(({ id }) => !ids.includes(id));
    }
    return Response.json({ items: state.items });
  });
  return state;
};

const button = (name: string) => screen.findByRole("button", { name });

/** Fragt nach dem Löschen von `title` und gibt die Rückfrage zurück. */
const ask = async (title: string) => {
  const trigger = await button(`Endgültig löschen: ${title}`);
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole("alertdialog", { name: `„${title}“ endgültig löschen?` });
};

const openList = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <DeletedItemsList accountId="a" />
      </ConfirmProvider>
    </QueryClientProvider>,
  );

beforeEach(() => toast.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("fragt über die Rückfrage der App, mit dem Fokus auf „Abbrechen“", async () => {
  const server = startServer();
  openList();
  const question = await ask("Angebot");
  expect(question.textContent).toContain("Das lässt sich nicht rückgängig machen.");
  const cancel = within(question).getByRole("button", { name: "Abbrechen" });
  expect(document.activeElement).toBe(cancel);
  fireEvent.click(cancel);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(server.destroyed).toEqual([]);
});

it("löscht nach dem Ja, sagt es, und der Fokus steht beim nächsten Element", async () => {
  const server = startServer();
  openList();
  const question = await ask("Angebot");
  fireEvent.click(within(question).getByRole("button", { name: "Endgültig löschen" }));
  await waitFor(() => expect(screen.queryByText("Angebot")).toBeNull());
  expect(server.destroyed).toEqual(["Angebot"]);
  expect(toast).toHaveBeenCalledWith("Endgültig gelöscht.");
  expect(document.activeElement).toBe(await button("Wiederherstellen: Rechnung"));
});

it("sagt, wenn der Server das Löschen ablehnt; das Element bleibt", async () => {
  startServer({ fails: true });
  openList();
  const question = await ask("Angebot");
  fireEvent.click(within(question).getByRole("button", { name: "Endgültig löschen" }));
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("gesperrt"), "error"),
  );
  expect(screen.getByText("Angebot")).toBeTruthy();
});
