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

/**
 * Der Server mit zwei Elementen. `fails`: Das Löschen dieses Elements lehnt er ab; `late`: Seine
 * Antwort zu „Angebot“ kommt erst dann an.
 */
const startServer = ({ fails = "", late = Promise.resolve() } = {}) => {
  const state = { items: [item("Angebot"), item("Rechnung")], destroyed: [] as string[] };
  vi.stubGlobal("fetch", async (path: string, { method, body }: RequestInit) => {
    const { ids } = JSON.parse(String(body ?? '{"ids":[]}')) as { ids: string[] };
    const rejected = ids.includes(fails);
    if (method === "POST" && path.endsWith("/destroy") && !rejected) {
      state.destroyed.push(...ids);
      state.items = state.items.filter(({ id }) => !ids.includes(id));
    }
    const answer = rejected
      ? Response.json({ error: "gesperrt" }, { status: 500 })
      : Response.json({ items: state.items });
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (ids.includes("Angebot")) await late;
    return answer;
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

const destroy = async (title: string) => {
  const question = await ask(title);
  fireEvent.click(within(question).getByRole("button", { name: "Endgültig löschen" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
};

/** Löscht „Angebot“; die Antwort kommt erst mit `arrive` an. */
const destroySlowly = async (server: { fails?: string } = {}) => {
  let arrive = () => {};
  const late = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  startServer({ ...server, late });
  openList();
  await destroy("Angebot");
  return () => arrive();
};

/** Löscht beide kurz nacheinander; erst danach kommt die Antwort zum ersten an. */
const destroyBoth = async (server: { fails?: string } = {}) => {
  const arrive = await destroySlowly(server);
  await destroy("Rechnung");
  await new Promise((resolve) => setTimeout(resolve, 60));
  arrive();
  await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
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
  startServer({ fails: "Angebot" });
  openList();
  const question = await ask("Angebot");
  fireEvent.click(within(question).getByRole("button", { name: "Endgültig löschen" }));
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("gesperrt"), "error"),
  );
  expect(screen.getByText("Angebot")).toBeTruthy();
});

it("sagt bei zwei schnellen Löschungen auch, dass die erste abgelehnt wurde", async () => {
  await destroyBoth({ fails: "Angebot" });
  expect(toast).toHaveBeenCalledWith(expect.stringContaining("gesperrt"), "error");
  expect(toast).toHaveBeenCalledWith("Endgültig gelöscht.");
  expect(screen.queryByText("Rechnung")).toBeNull();
});

it("zeigt nach zwei schnellen Löschungen keines der beiden wieder an", async () => {
  await destroyBoth();
  expect(await screen.findByText("Keine gelöschten Elemente.")).toBeTruthy();
});

it("sperrt das Element, solange es gelöscht wird, und lässt dem Knopf den Fokus", async () => {
  const arrive = await destroySlowly();
  const trigger = await button("Endgültig löschen: Angebot");
  expect(trigger.closest("li")?.getAttribute("aria-busy")).toBe("true");
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  fireEvent.click(trigger);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(await button("Wiederherstellen: Angebot")).toHaveProperty("disabled", true);
  expect(await button("Wiederherstellen: Rechnung")).toHaveProperty("disabled", false);
  arrive();
  await waitFor(() => expect(screen.queryByText("Angebot")).toBeNull());
  expect(toast.mock.calls).toEqual([["Endgültig gelöscht."]]);
});

it("gibt das Element wieder frei, wenn der Server das Löschen ablehnt", async () => {
  const arrive = await destroySlowly({ fails: "Angebot" });
  arrive();
  await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  expect(await button("Wiederherstellen: Angebot")).toHaveProperty("disabled", false);
  expect(await ask("Angebot")).toBeTruthy();
});
