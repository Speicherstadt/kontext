/** Zweite Stufe zurücksetzen: was der Dialog vorher sagt, und was er bei einem Teilerfolg tut. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/company-core/api";
import { ToastProvider } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import { SecondStepDialog } from "./second-step-dialog";

const { logout } = vi.hoisted(() => ({ logout: vi.fn(async () => {}) }));
vi.mock("@/auth/auth", () => ({
  useAuth: () => ({ logout }),
  useClient: () => ({ fetchSession: async () => Promise.reject(new Error("weg")) }),
}));

const ANNA = {
  id: "2",
  email: "anna@firma.de",
  fullName: "Anna Weber",
  active: true,
  secondStep: "both",
} as Employee;

const show = (employee: Employee, self = false) => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <SecondStepDialog employee={employee} self={self} onClose={onClose} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return onClose;
};

const answering = (...answers: Response[]) => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url}`);
    return answers.shift() ?? Response.json({ ok: true });
  });
  return calls;
};

const reset = () =>
  fireEvent.click(screen.getByRole("button", { name: m.company_second_step_reset_run() }));

afterEach(() => {
  cleanup();
  logout.mockClear();
  vi.unstubAllGlobals();
});

describe("Zweite Stufe zurücksetzen", () => {
  it.each([
    ["code", m.company_second_step_removes_code()],
    ["passkey", m.company_second_step_removes_passkey()],
    ["both", m.company_second_step_removes_both()],
  ] as const)("nennt bei „%s“, was entfernt wird", (secondStep, text) => {
    show({ ...ANNA, secondStep });
    expect(screen.getByRole("dialog").textContent).toContain(text);
    expect(screen.getByRole("dialog").textContent).toContain(
      m.company_second_step_password_enough({ name: "Anna Weber" }),
    );
  });

  it("verspricht Gesperrten keine Anmeldung", () => {
    show({ ...ANNA, active: false });
    expect(screen.getByRole("dialog").textContent).toContain(
      m.company_second_step_stays_locked({ name: "Anna Weber" }),
    );
    // Gesperrt heißt auch: Am Mailserver gelten weder Passwort noch App-Passwörter.
    expect(screen.getByRole("dialog").textContent).not.toContain(
      m.company_second_step_mail_programs(),
    );
  });

  it("bleibt nach einem Teilerfolg offen und versucht es noch einmal", async () => {
    const calls = answering(Response.json({ error: "Abmelden gescheitert" }, { status: 500 }));
    const onClose = show(ANNA);
    reset();
    expect((await screen.findByRole("alert")).textContent).toBe("Abmelden gescheitert");
    expect(onClose).not.toHaveBeenCalled();
    reset();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls).toEqual(Array(2).fill("DELETE /api/company/employees/2/two-factor"));
    expect(logout).not.toHaveBeenCalled();
  });

  it("warnt beim eigenen Konto und führt danach zur Anmeldung", async () => {
    answering();
    show({ ...ANNA }, true);
    expect(screen.getByRole("dialog").textContent).toContain(m.company_second_step_self());
    // Das eigene Passwort setzt man hier nicht zurück.
    expect(screen.getByRole("dialog").textContent).toContain(m.company_second_step_password_own());
    expect(screen.getByRole("dialog").textContent).not.toContain(
      m.company_second_step_password_too(),
    );
    reset();
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });
});
