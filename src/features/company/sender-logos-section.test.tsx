import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SenderLogosSection } from "./sender-logos-section";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession: async () => null }) }));

beforeEach(() => show.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Ein Server mit dem Schalter; `failing` lehnt jede Änderung ab. */
const setup = ({ enabled = true, failing = false } = {}) => {
  const state = { enabled, puts: [] as string[] };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json({ enabled: state.enabled });
    state.puts.push(`${url} ${init.body}`);
    if (failing) return Response.json({ error: "Geht gerade nicht" }, { status: 500 });
    state.enabled = JSON.parse(String(init.body)).enabled;
    return Response.json({ enabled: state.enabled });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SenderLogosSection />
    </QueryClientProvider>,
  );
  return state;
};

const logoSwitch = () =>
  screen.findByRole("switch", { name: "Logos der Absender zeigen", description: /Domain/ });

it("schaltet die Logos sofort aus, sagt es und behält den Fokus", async () => {
  const state = setup();
  const control = await logoSwitch();
  expect(control.getAttribute("aria-checked")).toBe("true");
  control.focus();
  await act(async () => fireEvent.click(control));
  await waitFor(() => expect(control.getAttribute("aria-checked")).toBe("false"));
  expect(state.puts).toEqual(['/api/company/sender-logos {"enabled":false}']);
  expect(show).toHaveBeenCalledWith("Gespeichert");
  // Ein gesperrter Knopf verlöre ihn, und wer mit der Tastatur schaltet, begänne wieder oben.
  expect((control as HTMLButtonElement).disabled).toBe(false);
  expect(document.activeElement).toBe(control);
});

it("ist nach dem Update aus und sagt vor dem Einschalten, dass der Server die Websites fragt", async () => {
  const state = setup({ enabled: false });
  const control = await screen.findByRole("switch", {
    name: "Logos der Absender zeigen",
    description: /Server.*Websites der Absender/,
  });
  expect(control.getAttribute("aria-checked")).toBe("false");
  await act(async () => fireEvent.click(control));
  await waitFor(() => expect(control.getAttribute("aria-checked")).toBe("true"));
  expect(state.puts).toEqual(['/api/company/sender-logos {"enabled":true}']);
});

it("nennt den Fehler und bleibt an, wenn der Server ablehnt", async () => {
  setup({ failing: true });
  const control = await logoSwitch();
  await act(async () => fireEvent.click(control));
  await waitFor(() => expect(show).toHaveBeenCalled());
  expect(show.mock.calls[0]?.[0]).toContain("Geht gerade nicht");
  expect(control.getAttribute("aria-checked")).toBe("true");
});
