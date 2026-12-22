import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { mailboxFolders } from "@/lib/mailbox-folders";
import { FolderTree } from "./mail-sidebar-nav";

const mocks = vi.hoisted(() => ({ kind: "shared" as string, mutate: vi.fn() }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => ({}) }));
vi.mock("./queries", () => ({
  useMailAccounts: () => [{ id: "acc", kind: mocks.kind } as MailAccount],
  useUpdateFolders: () => ({ mutate: mocks.mutate }),
}));

beforeEach(() => mocks.mutate.mockClear());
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

/** Zieht den Unterordner Keller an den oberen Rand von Lieferanten, also auf die oberste Ebene. */
const dragToTop = () => {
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
  const link = (name: string) => screen.getByRole("link", { name });
  fireEvent.dragStart(link("Keller"), { dataTransfer });
  const row = link("Lieferanten").parentElement!;
  row.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect;
  const drop = createEvent.drop(row, { dataTransfer });
  Object.defineProperty(drop, "clientY", { value: 2 });
  fireEvent(row, drop);
};

it("zieht im gemeinsamen Postfach einen Unterordner auf die oberste Ebene", () => {
  mocks.kind = "shared";
  dragToTop();
  expect(mocks.mutate.mock.calls[0]?.[0]).toEqual({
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
