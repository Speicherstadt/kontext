/** App-Passwörter für Mailprogramme: anlegen, einmal zeigen, widerrufen. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { MailAppPasswordsCard } from "./mail-app-passwords-card";

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), revoke: vi.fn() }));

vi.mock("@/jmap/app-passwords", () => ({
  listMailAppPasswords: () => mocks.list(),
  createMailAppPassword: (_client: unknown, name: string) => mocks.create(name),
  revokeMailAppPassword: (_client: unknown, id: string) => mocks.revoke(id),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", async (original) => ({
  ...(await original<object>()),
  useSession: () => ({ data: { username: "anna@firma.test" } }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: () => {} }) }));

const createOne = async () => {
  mocks.create.mockResolvedValue("app_geheim");
  fireEvent.click(await screen.findByRole("button", { name: m.mail_app_passwords_add() }));
  fireEvent.change(await screen.findByLabelText(m.app_passwords_name()), {
    target: { value: "Outlook" },
  });
  fireEvent.click(screen.getByRole("button", { name: m.app_passwords_create() }));
  await screen.findByTestId("app-password");
};

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MailAppPasswordsCard />
    </QueryClientProvider>,
  );

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.list.mockResolvedValue([]);
});
afterEach(cleanup);

describe("App-Passwörter für Mailprogramme", () => {
  it("zeigt das neue Passwort einmal", async () => {
    mocks.create.mockResolvedValue("app_geheim");
    show();
    fireEvent.click(await screen.findByRole("button", { name: m.mail_app_passwords_add() }));
    fireEvent.change(await screen.findByLabelText(m.app_passwords_name()), {
      target: { value: " Outlook " },
    });
    fireEvent.click(screen.getByRole("button", { name: m.app_passwords_create() }));
    expect((await screen.findByTestId("app-password")).textContent).toContain("app_geheim");
    expect(mocks.create).toHaveBeenCalledWith("Outlook");
    fireEvent.click(screen.getByRole("button", { name: m.agents_done() }));
    expect(screen.queryByText("app_geheim")).toBeNull();
  });

  it("behält das neue Passwort, wenn die Liste danach nicht lädt", async () => {
    mocks.list.mockResolvedValueOnce([]).mockRejectedValue(new Error("weg"));
    show();
    await createOne();
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByTestId("app-password").textContent).toContain("app_geheim");
  });

  it("sagt dazu, womit sich das Programm anmeldet, und setzt den Fokus dorthin", async () => {
    show();
    await createOne();
    expect(screen.getByText(/anna@firma\.test/).textContent).toContain("Mailserver");
    await waitFor(() => expect(document.activeElement?.textContent).toBe(m.app_passwords_once()));
  });

  it("sagt, warum keins entstand", async () => {
    mocks.create.mockRejectedValue(new Error("Limit erreicht"));
    show();
    fireEvent.click(await screen.findByRole("button", { name: m.mail_app_passwords_add() }));
    fireEvent.change(await screen.findByLabelText(m.app_passwords_name()), {
      target: { value: "Outlook" },
    });
    fireEvent.click(screen.getByRole("button", { name: m.app_passwords_create() }));
    expect((await screen.findByRole("alert")).textContent).toContain("Limit erreicht");
  });

  it("widerruft eines nach einer Rückfrage", async () => {
    mocks.list.mockResolvedValue([
      { id: "c", description: "Handy", createdAt: "2026-12-03T09:20:11Z" },
    ]);
    mocks.revoke.mockResolvedValue(undefined);
    show();
    fireEvent.click(await screen.findByRole("button", { name: m.app_passwords_revoke() }));
    fireEvent.click(screen.getByRole("button", { name: m.company_confirm() }));
    await waitFor(() => expect(mocks.revoke).toHaveBeenCalledWith("c"));
  });

  it("fehlt, wenn der Mailserver keine anbietet", async () => {
    mocks.list.mockRejectedValue(new Error("forbidden"));
    const { container } = show();
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});
