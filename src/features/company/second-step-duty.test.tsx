/** Die Pflicht zur zweiten Stufe einstellen: was der Dialog vorher sagt und wann er nicht einschaltet. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/company-core/api";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays, dateKey, fromLocal } from "@/lib/jscalendar";
import { m } from "@/paraglide/messages";
import { namesText, SecondStepDuty } from "./second-step-duty";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

const person = (fullName: string, patch: Partial<Employee> = {}) =>
  ({
    id: fullName,
    fullName,
    email: "x@firma.de",
    active: true,
    secondStep: "none",
    ...patch,
  }) as Employee;
const PEOPLE = [
  person("Anna Weber"),
  person("Max Becker", { secondStep: "code" }),
  person("Udo Gesperrt", { active: false }),
];
const DUTY = { from: null, proven: true, external: false, agents: 2, appPasswords: 0 };

const show = (patch: object = {}, saved: () => Response = () => Response.json({ from: null })) => {
  const puts: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (init.method !== "PUT") return Response.json({ ...DUTY, ...patch });
    puts.push(JSON.parse(String(init.body)));
    return saved();
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <TooltipProvider>
          <SecondStepDuty employees={PEOPLE} domains={[]} />
        </TooltipProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return puts;
};
const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const submit = () =>
  screen.getAllByRole("button", { name: m.company_duty_submit() }).at(-1) as HTMLButtonElement;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Pflicht zur zweiten Stufe", () => {
  it("sagt vorher, wen es trifft und was es nicht erfasst", async () => {
    show();
    await click(m.company_duty_turn_on());
    const text = (await screen.findByRole("dialog")).textContent ?? "";
    expect(text).toContain(m.company_duty_people({ count: 1, names: "Anna Weber" }));
    expect(text).toContain(m.company_duty_agents({ count: 2 }));
    expect(text).toContain("Outlook, Apple Mail und Handys brauchen dann ein App-Passwort");
    expect(text).toContain("Einstellungen → Passwort und Sicherheit");
    expect(text).toContain("nur einen Passkey");
    expect(text).not.toContain("App-Passwörter aus Kontext");
  });

  it("schlägt zwei Wochen vor und schaltet zu Beginn des Tages ein", async () => {
    const puts = show();
    await click(m.company_duty_turn_on());
    await screen.findByRole("dialog");
    fireEvent.click(submit());
    const day = addDays(dateKey(new Date()), 14);
    await waitFor(() =>
      expect(puts).toEqual([{ from: fromLocal(`${day}T00:00:00`).toISOString() }]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lässt den Dialog mit der Meldung offen, wenn der Server ablehnt", async () => {
    show({}, () => Response.json({ error: "Geht nicht" }, { status: 409 }));
    await click(m.company_duty_turn_on());
    await screen.findByRole("dialog");
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toBe("Geht nicht");
  });

  it.each([
    [{ proven: false }, m.company_duty_unproven()],
    [{ external: true }, m.company_duty_external()],
  ])("schaltet mit %o nicht ein und sagt, warum", async (patch, reason) => {
    show(patch);
    await click(m.company_duty_turn_on());
    expect((await screen.findByRole("dialog")).textContent).toContain(reason);
    expect(submit().disabled).toBe(true);
  });

  it("schaltet nach einer Rückfrage aus", async () => {
    const puts = show({ from: "2020-01-01T00:00:00.000Z", proven: false });
    await click(m.company_duty_turn_off());
    await click(m.company_confirm());
    await waitFor(() => expect(puts).toEqual([{ from: null }]));
  });

  it("kürzt eine lange Reihe von Namen", () => {
    expect(namesText(["A", "B", "C", "D", "E", "F", "G"])).toBe("A, B, C, D, E und 2 weitere");
  });
});
