/** Ordner hineinziehen, bis zur Antwort des Servers: Was gemeldet wird und was zugeklappt bleibt. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { mailboxFolders } from "@/lib/mailbox-folders";
import { FolderTree } from "./mail-sidebar-nav";

const mocks = vi.hoisted(() => ({ call: vi.fn(), show: vi.fn() }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call: mocks.call }) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: mocks.show }) }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => ({}) }));
vi.mock("./queries", async (original) => ({
  ...(await original<object>()),
  useMailAccounts: () => [{ id: "info", kind: "shared" }],
}));

const box = (id: string, parentId: string | null = null): Mailbox => ({
  id,
  name: id,
  role: null,
  parentId,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
});
const mailboxes = [
  box("Kunden"),
  box("Keller", "Kunden"),
  box("Lieferanten"),
  box("Bau", "Lieferanten"),
  box("Privat"),
  box("Steuer"),
];

type Answer = { ok: (result: object) => void; fail: (error: Error) => void };
const answers: Answer[] = [];
/** Beantwortet das n-te Speichern. */
const answer = async (n: number, how: "ok" | "fail") => {
  await waitFor(() => expect(answers).toHaveLength(n + 1));
  await act(async () =>
    how === "ok" ? answers[n]!.ok({ updated: {} }) : answers[n]!.fail(new Error("Nein")),
  );
};

const link = (name: string) => screen.getByRole("link", { name });
const dataTransfer = { setData: vi.fn(), types: [], effectAllowed: "", dropEffect: "" };
/** Zieht einen Ordner auf die Mitte eines anderen, also hinein. */
const dragInto = (from: string, to: string) => {
  fireEvent.dragStart(link(from), { dataTransfer });
  const row = link(to).parentElement!;
  row.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect;
  const drop = createEvent.drop(row, { dataTransfer });
  Object.defineProperty(drop, "clientY", { value: 10 });
  fireEvent(row, drop);
};

beforeEach(() => {
  answers.length = 0;
  mocks.show.mockClear();
  mocks.call.mockImplementation((method: string) =>
    method === "Mailbox/set"
      ? new Promise((ok, fail) => answers.push({ ok, fail }))
      : Promise.resolve({ list: mailboxes }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FolderTree
        accountId="info"
        mailbox={undefined}
        mailboxes={mailboxes}
        dropTarget={() => ({}) as never}
        tree={mailboxFolders(mailboxes, { hideEmpty: false }).folders}
      />
    </QueryClientProvider>,
  );
});
afterEach(cleanup);

it("meldet beide Ziele bei zwei schnellen Zügen", async () => {
  dragInto("Privat", "Kunden");
  dragInto("Steuer", "Lieferanten");
  await answer(0, "ok");
  await answer(1, "ok");
  await waitFor(() => expect(mocks.show).toHaveBeenCalledWith("Nach „Lieferanten“ verschoben"));
  expect(mocks.show).toHaveBeenCalledWith("Nach „Kunden“ verschoben");
});

it("meldet den Fehler des ersten von zwei schnellen Zügen", async () => {
  dragInto("Privat", "Kunden");
  dragInto("Steuer", "Lieferanten");
  await answer(0, "fail");
  await answer(1, "ok");
  await waitFor(() => expect(mocks.show).toHaveBeenCalledWith("Nach „Lieferanten“ verschoben"));
  expect(mocks.show).toHaveBeenCalledWith(expect.stringContaining("Nein"), "error");
});

it("meldet bei einem Fehler keinen Erfolg", async () => {
  dragInto("Privat", "Kunden");
  await answer(0, "fail");
  await waitFor(() =>
    expect(mocks.show).toHaveBeenCalledWith(expect.stringContaining("Nein"), "error"),
  );
  expect(mocks.show).toHaveBeenCalledTimes(1);
});

it("lässt andere zugeklappte Ordner zu", () => {
  for (const button of screen.getAllByRole("button", { expanded: true })) fireEvent.click(button);
  dragInto("Privat", "Kunden");
  expect(link("Keller")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Bau" })).toBeNull();
});
