import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppIdentitySection } from "./app-identity-section";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));

beforeEach(() => show.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = async ({ failing = false } = {}) => {
  const puts: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json({ name: "Kontext", color: "gray" });
    puts.push(`${url} ${init.body}`);
    return failing
      ? Response.json({ error: "Geht gerade nicht" }, { status: 500 })
      : Response.json(JSON.parse(String(init.body)));
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AppIdentitySection />
    </QueryClientProvider>,
  );
  const name = (await screen.findByRole("textbox", { name: "Name" })) as HTMLInputElement;
  const save = screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement;
  return { puts, name, save };
};

it("speichert Name und Farbe zusammen, und erst, wenn sich etwas geändert hat", async () => {
  const { puts, name, save } = await setup();
  expect(save.disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Grau", pressed: true })).toBeTruthy();
  fireEvent.change(name, { target: { value: " Kontext Weber " } });
  fireEvent.click(screen.getByRole("button", { name: "Blau" }));
  expect(screen.getByRole("button", { name: "Blau", pressed: true })).toBeTruthy();
  await act(async () => fireEvent.click(save));
  await waitFor(() => expect(show).toHaveBeenCalledWith("Gespeichert"));
  expect(puts).toEqual(['/api/company/app {"name":"Kontext Weber","color":"blue"}']);
  expect(name.value).toBe("Kontext Weber");
  await waitFor(() => expect(save.disabled).toBe(true));
});

it("speichert keinen leeren Namen", async () => {
  const { name, save } = await setup();
  fireEvent.change(name, { target: { value: "  " } });
  expect(save.disabled).toBe(true);
});

it("nennt den Fehler und behält die Eingabe", async () => {
  const { name, save } = await setup({ failing: true });
  fireEvent.change(name, { target: { value: "Weber" } });
  await act(async () => fireEvent.click(save));
  await waitFor(() => expect(show.mock.calls[0]?.[0]).toContain("Geht gerade nicht"));
  expect(name.value).toBe("Weber");
});
