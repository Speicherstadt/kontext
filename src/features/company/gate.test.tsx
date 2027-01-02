/** Lädt die Firma nach einer Änderung nicht neu, bleibt die Seite: Ein Passwort darin gibt es nur einmal. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@/company-core/api";
import { useIsCompanyAdmin } from "@/company-core/queries";
import { ToastProvider } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import { EmployeesSection } from "./employees-section";
import { ResourcesSection } from "./resources-section";

const { fetchSession } = vi.hoisted(() => ({ fetchSession: vi.fn() }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession }) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    search,
    children,
  }: {
    to: string;
    search: { section: string };
    children: ReactNode;
  }) => <a href={`${to}?section=${search.section}`}>{children}</a>,
}));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("@/features/presence/person-avatar", () => ({
  EmployeeAvatar: () => null,
  EmployeePresence: () => null,
}));

const PASSWORD = "abcd-efgh-ijkm-npqr";

const person = (id: string, fullName: string, admin = false) => ({
  id,
  fullName,
  email: `${id}@firma.de`,
  aliases: [],
  mailboxIds: [],
  admin,
  active: true,
  twoFactor: false,
  usedBytes: 0,
  quotaBytes: null,
});

const companyOf = (...employees: ReturnType<typeof person>[]) =>
  ({
    selfId: "jonas",
    employees,
    mailboxes: [],
    domains: [{ id: "d1", name: "firma.de" }],
  }) as unknown as Company;

const JONAS = person("jonas", "Jonas Weber", true);
const FIRMA = companyOf(JONAS, person("anna", "Anna Weber"));

const badGateway = () => new Response("Bad Gateway", { status: 502 });
const denied = () => Response.json({ error: "Keine Berechtigung" }, { status: 403 });

type Answers = Record<string, () => Response | Promise<Response>>;

/** Die Antworten je „Methode Pfad“ unter /api/company; ein Test ändert sie unterwegs. */
const serve = (own: Answers = {}): Answers => {
  const answers: Answers = {
    "GET ": () => Response.json(FIRMA),
    "GET /me": () => Response.json({ admin: true }),
    "GET /edition": () => Response.json({ edition: "community" }),
    "POST /employees": () => Response.json({ id: "paul", password: PASSWORD }),
    "POST /employees/anna/password": () => Response.json({ password: PASSWORD }),
    ...own,
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = url.replace("/api/company", "");
    const answer = answers[`${init?.method ?? "GET"} ${path}`];
    return answer ? answer() : new Response("", { status: 404 });
  });
  return answers;
};

const Navigation = () => (useIsCompanyAdmin() ? <nav>{m.nav_admin()}</nav> : null);

const show = (Section = EmployeesSection) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <Navigation />
        <main>
          <Section />
        </main>
      </ToastProvider>
    </QueryClientProvider>,
  );

const button = (name: string | RegExp) => screen.findByRole("button", { name });

/** Es darf nicht nur kurz aufblitzen: warten, bis auch die gescheiterten Antworten angekommen sind. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const createPaul = async () => {
  fireEvent.click(await button(m.company_employee_new()));
  fireEvent.change(screen.getByLabelText(m.company_name()), { target: { value: "Paul Azubi" } });
  fireEvent.change(screen.getByLabelText(m.company_email_local()), { target: { value: "paul" } });
  fireEvent.click(await button(m.company_create()));
  await settle();
};

const resetAnna = async () => {
  fireEvent.click(await button(/Anna Weber/));
  fireEvent.click(await button(m.company_password_reset()));
  fireEvent.click(await button(m.company_confirm()));
  await settle();
};

const shownPassword = () => screen.queryByTestId("new-password")?.textContent;

beforeEach(() => {
  fetchSession.mockResolvedValue({ accounts: {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Passwort, das es nur einmal gibt", () => {
  it.each([
    ["nach dem Anlegen", createPaul],
    ["nach dem Zurücksetzen", resetAnna],
  ])("bleibt %s, wenn die Firma nicht neu lädt", async (_, change) => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    await change();
    expect(shownPassword()).toBe(PASSWORD);
    expect(screen.queryByText(m.company_forbidden())).toBeNull();
  });

  it("bleibt, wenn der ganze Server nicht zu erreichen ist", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    const offline = () => {
      throw new TypeError("Failed to fetch");
    };
    for (const path of ["GET ", "GET /me", "GET /edition"]) answers[path] = offline;
    fetchSession.mockRejectedValue(new TypeError("Failed to fetch"));
    await createPaul();
    expect(shownPassword()).toBe(PASSWORD);
  });

  it("bleibt nach dem Wiederherstellen eines gelöschten Kontos", async () => {
    const account = { id: "t1", kind: "employee", email: "max@firma.de" };
    const answers = serve({
      "GET /edition": () => Response.json({ edition: "enterprise" }),
      "GET /deleted-accounts": () => Response.json({ retentionDays: 30, accounts: [account] }),
      "POST /deleted-accounts/t1/restore": () => Response.json({ password: PASSWORD }),
    });
    show();
    fireEvent.click(await button(m.company_restore()));
    answers["GET "] = badGateway;
    fireEvent.click(await button(m.company_confirm()));
    await settle();
    expect(shownPassword()).toBe(PASSWORD);
  });

  it("bleibt, wenn die Person nach dem Neuladen anders heißt", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    await resetAnna();
    answers["GET "] = () => Response.json(companyOf(JONAS, person("anna", "Anna Klein")));
    fireEvent.click(screen.getByRole("button", { name: m.pwa_reload() }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(shownPassword()).toBe(PASSWORD);
  });
});

describe("Eigenes Passwort", () => {
  it("führt zu „Passwort und Sicherheit“, statt es zurückzusetzen", async () => {
    serve();
    show();
    fireEvent.click(await button(/Jonas Weber/));
    expect(screen.queryByRole("button", { name: m.company_password_reset() })).toBeNull();
    const link = screen.getByRole<HTMLAnchorElement>("link", {
      name: m.settings_password_change(),
    });
    expect(link.getAttribute("href")).toBe("/settings?section=security");
  });

  it("nennt keinen Weg, wo sich das Konto über das Firmenkonto anmeldet", async () => {
    serve({
      "GET /edition": () => Response.json({ edition: "enterprise" }),
      "GET /sso": () =>
        Response.json({ domains: [{ id: "d1", name: "firma.de", sso: true, scim: false }] }),
    });
    show();
    fireEvent.click(await button(/Jonas Weber/));
    expect(await screen.findByText(m.company_employee_sso_hint())).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.company_password_reset() })).toBeNull();
    expect(screen.queryByRole("link", { name: m.settings_password_change() })).toBeNull();
  });
});

describe("Fokus nach „Neu laden“", () => {
  // jsdom rechnet kein Layout: Ohne `offsetParent` gälte jeder Bereich als verborgen.
  const layout = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent")!;
  beforeEach(() =>
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true,
      get: () => document.body,
    }),
  );
  afterEach(() => Object.defineProperty(HTMLElement.prototype, "offsetParent", layout));

  const reload = async () => {
    const reloadButton = await button(m.pwa_reload());
    reloadButton.focus();
    fireEvent.click(reloadButton);
    await settle();
  };

  it("geht in den Inhalt, wenn der Knopf mit dem Hinweis verschwindet", async () => {
    const answers = serve({ "GET ": badGateway });
    show();
    await button(m.pwa_reload());
    answers["GET "] = () => Response.json(FIRMA);
    await reload();
    expect(screen.queryByRole("button", { name: m.pwa_reload() })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("geht nicht verloren, wenn es wieder nicht lädt", async () => {
    // Mit etwas Wartezeit wie im Netz: Dazwischen steht „Wird geladen“ statt des Knopfes.
    const slowly = () =>
      new Promise<Response>((resolve) => setTimeout(() => resolve(badGateway()), 10));
    serve({ "GET ": slowly });
    show();
    await reload();
    expect(await button(m.pwa_reload())).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("bleibt, wo die Person inzwischen ist", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    await createPaul();
    fireEvent.click(await button(m.company_done()));
    answers["GET "] = () => Response.json(FIRMA);
    fireEvent.click(await button(m.pwa_reload()));
    const anna = await button(/Anna Weber/);
    anna.focus();
    await settle();
    expect(screen.queryByRole("button", { name: m.pwa_reload() })).toBeNull();
    expect(document.activeElement).toBe(anna);
  });
});

describe("Hinweis auf den veralteten Stand", () => {
  it("ist auch hinter dem offenen Dialog zu hören und lässt ihm den Fokus", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    await createPaul();
    expect(screen.getByRole("status").textContent).toContain("502");
    // Vorgelesen wird nur, was in einem Bereich dazukommt, der schon vorher da war.
    expect(screen.getByRole("status").closest("[aria-live=polite]")).toBeTruthy();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  });

  it("geht mit „Neu laden“, sobald der Server wieder antwortet", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    await createPaul();
    fireEvent.click(await button(m.company_done()));
    answers["GET "] = () => Response.json(companyOf(JONAS, person("paul", "Paul Azubi")));
    fireEvent.click(await button(m.pwa_reload()));
    expect(await button(/Paul Azubi/)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("holt mit „Neu laden“ auch die Räume neu", async () => {
    const room = (description: string) => ({
      id: description,
      description,
      email: "raum@firma.de",
      kind: "room",
      booking: { mode: "manual" },
    });
    const answers = serve({ "GET /resources": () => Response.json({ resources: [room("Alt")] }) });
    show(ResourcesSection);
    await button(/Alt/);
    answers["GET "] = badGateway;
    fireEvent.click(await button(m.company_resource_new()));
    const dialog = within(screen.getByRole("dialog"));
    answers["POST /resources"] = () => Response.json({ id: "neu" });
    answers["GET /resources"] = badGateway;
    fireEvent.change(dialog.getByLabelText(m.company_email_local()), { target: { value: "neu" } });
    fireEvent.submit(screen.getByRole("dialog").querySelector("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    answers["GET "] = () => Response.json(FIRMA);
    answers["GET /resources"] = () => Response.json({ resources: [room("Neu")] });
    fireEvent.click(await button(m.pwa_reload()));
    expect(await screen.findByText("Neu")).toBeTruthy();
  });

  it("lässt die Firmenverwaltung in der Navigation", async () => {
    const answers = serve();
    show();
    await button(/Anna Weber/);
    answers["GET "] = badGateway;
    answers["GET /me"] = badGateway;
    await createPaul();
    expect(screen.getByRole("navigation", { hidden: true })).toBeTruthy();
  });
});

describe("Entzogenes Recht", () => {
  it.each([
    ["403", denied],
    ["401", () => Response.json({ error: "Nicht angemeldet" }, { status: 401 })],
  ])(
    "nimmt bei %s alle Daten der Firma weg, auch wenn der Server danach ausfällt",
    async (_, answer) => {
      const answers = serve();
      const { unmount } = show();
      await button(/Anna Weber/);
      answers["GET "] = answer;
      answers["GET /me"] = () => Response.json({ admin: false });
      await resetAnna();
      expect(screen.getByText(m.company_forbidden())).toBeTruthy();
      expect(document.body.textContent).not.toContain("Anna");
      expect(screen.queryByRole("navigation", { hidden: true })).toBeNull();
      answers["GET "] = badGateway;
      // Der Browser ist wieder online: TanStack Query fragt von selbst noch einmal.
      act(() => void window.dispatchEvent(new Event("offline")));
      act(() => void window.dispatchEvent(new Event("online")));
      await settle();
      expect(document.body.textContent).not.toContain("Anna");
      unmount();
    },
  );
});

it("nennt beim ersten Aufruf den Fehler, nicht das fehlende Recht", async () => {
  const answers = serve({
    "GET ": () => Response.json({ error: "Stalwart schläft" }, { status: 500 }),
  });
  show();
  expect(await screen.findByText(m.common_error({ message: "Stalwart schläft" }))).toBeTruthy();
  expect(screen.queryByText(m.company_forbidden())).toBeNull();
  answers["GET "] = () => Response.json(FIRMA);
  fireEvent.click(await button(m.pwa_reload()));
  expect(await button(/Anna Weber/)).toBeTruthy();
});
