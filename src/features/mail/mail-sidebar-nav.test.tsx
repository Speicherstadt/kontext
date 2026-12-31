import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { mailboxFolders } from "@/lib/mailbox-folders";
import { FolderTree, SystemFolder } from "./mail-sidebar-nav";

const mocks = vi.hoisted(() => ({
  kind: "shared" as string,
  mutate: vi.fn(async () => {}),
  show: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, ...props }: { children: ReactNode; "aria-current"?: "true" }) => (
    <a href="/" aria-current={props["aria-current"]}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: mocks.show }) }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => ({}) }));
vi.mock("./queries", () => ({
  useMailAccounts: () => [{ id: "acc", kind: mocks.kind } as MailAccount],
  useUpdateFolders: () => ({ mutateAsync: mocks.mutate }),
}));

beforeEach(() => {
  mocks.mutate.mockClear();
  localStorage.clear();
});
afterEach(cleanup);

const box = (id: string, parentId: string | null = null): Mailbox => ({
  id,
  name: id,
  role: null,
  parentId,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
});
const mailboxes = [box("Kunden"), box("Keller", "Kunden"), box("Lieferanten")];

const dataTransfer = { setData: vi.fn(), types: [], effectAllowed: "", dropEffect: "" };

const link = (name: string) => screen.getByRole("link", { name });

/** Zieht einen Ordner auf eine Zeile (20 px hoch), `y` von oben. */
const drag = (from: string, to: string, y: number) => {
  fireEvent.dragStart(link(from), { dataTransfer });
  const row = link(to).parentElement!;
  row.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect;
  const drop = createEvent.drop(row, { dataTransfer });
  Object.defineProperty(drop, "clientY", { value: y });
  fireEvent(row, drop);
};

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FolderTree
        accountId="acc"
        mailbox={undefined}
        mailboxes={mailboxes}
        dropTarget={() => ({}) as never}
        tree={mailboxFolders(mailboxes, { hideEmpty: false }).folders}
      />
    </QueryClientProvider>,
  );

/** Der Unterordner Keller an den oberen Rand von Lieferanten, also auf die oberste Ebene. */
const dragToTop = () => {
  show();
  drag("Keller", "Lieferanten", 2);
};

it("zieht im gemeinsamen Postfach einen Unterordner auf die oberste Ebene", () => {
  mocks.kind = "shared";
  dragToTop();
  expect(mocks.mutate).toHaveBeenCalledWith({
    Kunden: { sortOrder: 1 },
    Keller: { sortOrder: 2, parentId: null },
    Lieferanten: { sortOrder: 3 },
  });
});

// Stalwart: „You are not allowed to create root folders.“ (crates/jmap/src/mailbox/set.rs, v1.3.1)
it("bietet das im übergebenen Postfach nicht an", () => {
  mocks.kind = "handedOver";
  dragToTop();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it("klappt den Zielordner auf und meldet es, wenn ein Ordner hineingezogen wird", async () => {
  mocks.kind = "shared";
  mocks.show.mockClear();
  show();
  fireEvent.click(screen.getByRole("button", { expanded: true }));
  expect(screen.queryByRole("link", { name: "Keller" })).toBeNull();
  drag("Lieferanten", "Kunden", 10);
  expect(link("Keller")).toBeTruthy();
  await waitFor(() => expect(mocks.show).toHaveBeenCalledWith("Nach „Kunden“ verschoben"));
});

const arrow = () => screen.getByRole("button", { name: "Kunden" });
const subfolder = () => screen.queryByRole("link", { name: "Keller" });

/** Baut den Baum frisch, wie nach einem Neuladen der Seite: storedSet liest beim Laden. */
const showReloaded = async (active?: string, accountId = "acc") => {
  cleanup();
  vi.resetModules();
  const { FolderTree: Tree } = await import("./mail-sidebar-nav");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Tree
        accountId={accountId}
        mailbox={mailboxes.find((candidate) => candidate.id === active)}
        mailboxes={mailboxes}
        dropTarget={() => ({}) as never}
        tree={mailboxFolders(mailboxes, { hideEmpty: false }).folders}
      />
    </QueryClientProvider>,
  );
};

it("merkt sich einen zugeklappten Unterordner über ein Neuladen, je Postfach", async () => {
  await showReloaded();
  expect(subfolder()).toBeTruthy();
  fireEvent.click(arrow());

  await showReloaded();
  expect(arrow().getAttribute("aria-expanded")).toBe("false");
  expect(subfolder()).toBeNull();
  // Ordner-IDs wiederholen sich über Postfächer.
  await showReloaded(undefined, "other");
  expect(subfolder()).toBeTruthy();
});

it("markiert den Elternordner nur zugeklappt, wenn der offene Ordner darunter liegt", async () => {
  await showReloaded("Keller");
  expect(link("Kunden").getAttribute("aria-current")).toBeNull();
  fireEvent.click(arrow());
  expect(link("Kunden").getAttribute("aria-current")).toBe("true");
});

const showTree = (
  accountId: string,
  boxes: Mailbox[],
  active: Mailbox | undefined,
  dropTarget: (target: unknown) => unknown = () => ({}),
) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FolderTree
        accountId={accountId}
        mailbox={active}
        mailboxes={boxes}
        dropTarget={dropTarget as never}
        tree={mailboxFolders(boxes, { hideEmpty: false }).folders}
      />
    </QueryClientProvider>,
  );

it("markiert den zugeklappten Ordner auch, wenn der offene zwei Ebenen darunter liegt", () => {
  const deep = [box("Kunden"), box("Meier", "Kunden"), box("Angebote", "Meier")];
  showTree("tief", deep, deep[2]);
  fireEvent.click(arrow());
  expect(link("Kunden").getAttribute("aria-current")).toBe("true");
});

it("nimmt eine Mail auch auf dem Pfeil des Ordners an", () => {
  const dropped = vi.fn();
  showTree("ablage", mailboxes, undefined, (target) => ({ onDrop: () => dropped(target) }));
  fireEvent.drop(arrow(), { dataTransfer });
  expect(dropped).toHaveBeenCalledWith({ accountId: "ablage", mailboxId: "Kunden" });
});

// „…“ liegt mit der Maus unsichtbar über dem Ende der Zeile, dort, wo die Zahl steht.
it.each([
  ["nimmt eine Mail auch auf „…“ eines Standardordners an", "archive", 1],
  ["nimmt auf „…“ der Entwürfe keine Mail an", "drafts", 0],
])("%s", (_, role, times) => {
  const dropped = vi.fn();
  const folder = { ...box("b7"), role, totalEmails: 3 } as Mailbox;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SystemFolder
        accountId="acc"
        box={folder}
        mailbox={undefined}
        mailboxes={[folder]}
        dropTarget={(target) => ({ onDrop: () => dropped(target) }) as never}
      />
    </QueryClientProvider>,
  );
  fireEvent.drop(screen.getByRole("button", { name: /^Ordnermenü/ }), { dataTransfer });
  expect(dropped).toHaveBeenCalledTimes(times);
  if (times) expect(dropped).toHaveBeenCalledWith({ accountId: "acc", mailboxId: "b7" });
});
