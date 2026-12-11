import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Card } from "@/lib/chat-cards";
import { MessageCard } from "./message-card";

// What this person (Jonas, account "jonas") sees; each test sets it.
const world = vi.hoisted(() => ({
  sessionAccounts: ["jonas"] as string[],
  sessionPending: false,
  accounts: [] as { id: string }[],
  tasks: [] as { id: string; accountId: string; status: string }[],
  tasksPending: false,
  contacts: [] as { id: string; accountId: string }[],
  contactsPending: false,
  principals: [] as { id: string; type: string; name: string; email?: string }[],
}));

vi.mock("@/mail-core/accounts", () => ({ useMailAccounts: () => world.accounts }));
// The JMAP session: every account one may open (mailboxes, boards, address books).
vi.mock("@/auth/session", () => ({
  useSession: () => ({
    data: world.sessionPending
      ? undefined
      : { accounts: Object.fromEntries(world.sessionAccounts.map((id) => [id, {}])) },
  }),
}));
vi.mock("@/features/tasks/queries", () => ({
  useTasks: () => ({ tasks: world.tasks, isPending: world.tasksPending }),
  useStatusLabel: () => () => "Offen",
}));
vi.mock("@/contacts-core/queries", () => ({
  useContacts: () => ({ data: world.contacts, isPending: world.contactsPending }),
}));
vi.mock("@/directory/queries", () => ({ usePrincipals: () => ({ data: world.principals }) }));
vi.mock("./mail-copy", () => ({ MailCopyDialog: () => null }));
vi.mock("@/features/links/item-link", async (original) => ({
  ...(await original<typeof import("@/features/links/item-link")>()),
  ItemLink: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="/item" className={className}>
      {children}
    </a>
  ),
}));

const JONAS = { id: "jonas", type: "individual", name: "Jonas Weber" };
const MAX = { id: "max", type: "individual", name: "Max Becker" };

const card = (over: Partial<Card>): Card => ({
  kind: "mail",
  accountId: "max",
  ref: "m1",
  threadId: null,
  party: "kunde@example.org",
  label: "Angebot Heizung",
  detail: "Kunde · 3. Dez., 10:12",
  ...over,
});

afterEach(() => {
  cleanup();
  Object.assign(world, {
    sessionAccounts: ["jonas"],
    sessionPending: false,
    accounts: [],
    tasks: [],
    tasksPending: false,
    contacts: [],
    contactsPending: false,
    principals: [],
  });
});

describe("MessageCard ohne Zugriff (Gegenprobe #485)", () => {
  it("zeigt Schloss, gestrichelten Rahmen und »Kein Zugriff« als Text, keinen Link", () => {
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    const { container } = render(<MessageCard card={card({})} />);
    expect(container.textContent).toContain("Kein Zugriff · liegt bei Max Becker");
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("svg.lucide-lock")).not.toBeNull();
    expect(container.querySelector("svg.lucide-mail")).toBeNull();
    expect(container.firstElementChild?.className).toContain("border-dashed");
  });

  it("lässt eine Karte, die man öffnen kann, wie sie ist", () => {
    world.accounts = [{ id: "jonas" }, { id: "max" }];
    world.principals = [JONAS, MAX];
    const { container } = render(<MessageCard card={card({})} />);
    expect(container.querySelector("a")).not.toBeNull();
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
    expect(container.querySelector("a")?.className).not.toContain("border-dashed");
  });

  it("lässt eine als Kopie geteilte Mail ohne Schloss und ohne gestrichelten Rahmen", () => {
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    const { container } = render(<MessageCard card={card({ copyId: "c1" })} />);
    expect(container.textContent).toContain("Als Kopie geteilt");
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
    expect(container.querySelector("button")?.className).not.toContain("border-dashed");
  });
});

describe("MessageCard: »Kein Zugriff« nur, wenn es stimmt", () => {
  it("sagt der Besitzerin einer vor über 30 Tagen erledigten Aufgabe nicht »Kein Zugriff«", () => {
    // GET /api/tasks liefert erledigte Aufgaben nur 30 Tage (DONE_DAYS): Die Aufgabe liegt auf
    // Jonas' eigenem Board, steht aber nicht mehr in der Liste.
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    world.tasks = [];
    const { container } = render(
      <MessageCard
        card={card({ kind: "task", accountId: "jonas", ref: "t-alt", label: "Heizung warten" })}
      />,
    );
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("sagt nicht »Kein Zugriff«, solange die Aufgaben noch laden", () => {
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    world.tasksPending = true;
    const { container } = render(
      <MessageCard
        card={card({ kind: "task", accountId: "jonas", ref: "t1", label: "Heizung warten" })}
      />,
    );
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("sagt nicht »Kein Zugriff«, solange die Kontakte noch laden", () => {
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    world.contactsPending = true;
    const { container } = render(
      <MessageCard
        card={card({ kind: "contact", accountId: "jonas", ref: "k1", label: "Erika Muster" })}
      />,
    );
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("sagt nicht »Kein Zugriff«, solange die Sitzung noch lädt", () => {
    world.sessionPending = true;
    world.principals = [JONAS, MAX];
    const { container } = render(<MessageCard card={card({})} />);
    expect(container.textContent).not.toContain("Kein Zugriff");
    expect(container.querySelector("svg.lucide-lock")).toBeNull();
  });

  // Stalwart listet in der JMAP-Sitzung jedes Konto, das einem etwas freigegeben hat, ein
  // Adressbuch etwa (server/account-rights.ts); ein Postfach wird es dadurch nicht.
  it("sperrt die Mail einer Kollegin, die nur ihr Adressbuch freigegeben hat", () => {
    world.sessionAccounts = ["jonas", "max"];
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    const { container } = render(<MessageCard card={card({})} />);
    expect(container.textContent).toContain("Kein Zugriff · liegt bei Max Becker");
    expect(container.querySelector("svg.lucide-lock")).not.toBeNull();
    expect(container.firstElementChild?.className).toContain("border-dashed");
  });

  it("sperrt die Aufgabe einer Kollegin, die nur ihr Adressbuch freigegeben hat", () => {
    // GET /api/tasks liefert nur Aufgaben auf Boards der eigenen Postfächer (server/tasks/routes.ts).
    world.sessionAccounts = ["jonas", "max"];
    world.accounts = [{ id: "jonas" }];
    world.principals = [JONAS, MAX];
    const { container } = render(
      <MessageCard card={card({ kind: "task", accountId: "max", ref: "t9", label: "Lager" })} />,
    );
    expect(container.textContent).toContain("Kein Zugriff · liegt bei Max Becker");
    expect(container.querySelector("svg.lucide-lock")).not.toBeNull();
  });

  it("sperrt die Aufgabe auf einem fremden Board, ohne Akzentfarbe", () => {
    world.principals = [JONAS, MAX];
    const { container } = render(
      <MessageCard card={card({ kind: "task", accountId: "max", ref: "t9", label: "Lager" })} />,
    );
    expect(container.textContent).toContain("Kein Zugriff · liegt bei Max Becker");
    expect(container.querySelector("svg.lucide-lock")?.parentElement?.className).not.toContain(
      "accent",
    );
  });
});
