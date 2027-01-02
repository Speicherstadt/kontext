import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { APP_IDENTITY_KEY } from "@/app-identity/queries";
import { AppIdentitySection } from "./app-identity-section";

const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));

beforeEach(() => show.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = async ({ failing = false, until = Promise.resolve() } = {}) => {
  const puts: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json({ name: "Kontext", color: "gray" });
    puts.push(`${url} ${init.body}`);
    await until;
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

// Die Wurzel der App hat Name und Farbe beim Start geholt; seitdem hat jemand anderes den Namen geändert.
it("überschreibt mit einer neuen Farbe nicht den Namen, den inzwischen jemand anderes gespeichert hat", async () => {
  const puts: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json({ name: "Kontext Weber", color: "gray" });
    puts.push(JSON.parse(String(init.body)));
    return Response.json(puts.at(-1));
  });
  const client = new QueryClient();
  client.setQueryData(APP_IDENTITY_KEY, { name: "Kontext", color: "gray" }, { updatedAt: 1 });
  render(
    <QueryClientProvider client={client}>
      <AppIdentitySection />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(client.getQueryData(APP_IDENTITY_KEY)).toEqual({ name: "Kontext Weber", color: "gray" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Blau" }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
  expect(puts).toEqual([{ name: "Kontext Weber", color: "blue" }]);
});

it("behält eine Farbe, die jemand wählt, während der Name noch gespeichert wird", async () => {
  const answer = Promise.withResolvers<void>();
  const { name, save } = await setup({ until: answer.promise });
  fireEvent.change(name, { target: { value: "Weber" } });
  await act(async () => fireEvent.click(save));
  fireEvent.click(screen.getByRole("button", { name: "Blau" }));
  await act(async () => answer.resolve());
  await waitFor(() => expect(show).toHaveBeenCalledWith("Gespeichert"));
  expect(screen.getByRole("button", { name: "Blau", pressed: true })).toBeTruthy();
  expect(save.disabled).toBe(false);
});
