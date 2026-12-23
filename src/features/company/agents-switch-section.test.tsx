import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { AgentsSwitchSection } from "./agents-switch-section";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The section at a server in this state; says what the switch sent. */
const open = async (state: { enabled: boolean; fixed: boolean }) => {
  const sent: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.body) return Response.json(state);
      const body = JSON.parse(String(init.body));
      sent.push(body);
      return Response.json({ ...state, ...body });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <AgentsSwitchSection />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return { sent, toggle: await screen.findByRole<HTMLButtonElement>("switch") };
};

it("asks before it switches off, as that disconnects everyone's agents", async () => {
  const { sent, toggle } = await open({ enabled: true, fixed: false });
  fireEvent.click(toggle);
  fireEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(sent).toEqual([]);
  expect(toggle.getAttribute("aria-checked")).toBe("true");

  fireEvent.click(toggle);
  fireEvent.click(await screen.findByRole("button", { name: "KI-Agenten abschalten" }));
  await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
  expect(sent).toEqual([{ enabled: false }]);
});

it("switches on without a question", async () => {
  const { sent, toggle } = await open({ enabled: false, fixed: false });
  fireEvent.click(toggle);
  await waitFor(() => expect(sent).toEqual([{ enabled: true }]));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("only shows what the server's environment sets", async () => {
  const { toggle } = await open({ enabled: false, fixed: true });
  expect(toggle.disabled).toBe(true);
  expect(screen.getByText(/Auf dem Server fest eingestellt/)).toBeTruthy();
});
