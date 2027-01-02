import { beforeEach, expect, it, vi } from "vitest";

vi.mock("workbox-core", () => ({ clientsClaim: () => {} }));
vi.mock("workbox-precaching", () => ({
  cleanupOutdatedCaches: () => {},
  createHandlerBoundToURL: () => () => {},
  precacheAndRoute: () => {},
}));
vi.mock("workbox-routing", () => ({ NavigationRoute: class {}, registerRoute: () => {} }));

/** Ein Push ohne offenes Fenster; zurück kommt das Symbol der Mitteilung, die der Worker zeigt. */
const shownFor = async (answer: () => Promise<Response>) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn(async (_title: string, _options: { icon: string }) => {});
  vi.stubGlobal("self", {
    __WB_MANIFEST: [],
    addEventListener: (type: string, listen: (event: unknown) => void) =>
      listeners.set(type, listen),
    clients: { matchAll: async () => [] },
    registration: { showNotification },
  });
  vi.stubGlobal("fetch", answer);
  await import("./service-worker");
  const waiting: Promise<unknown>[] = [];
  listeners.get("push")!({
    data: { json: () => ({ title: "Jonas", body: "Hallo", url: "/chat", tag: "c1" }) },
    waitUntil: (work: Promise<unknown>) => waiting.push(work),
  });
  await Promise.all(waiting);
  return showNotification.mock.calls[0]?.[1].icon;
};

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

it("zeigt einen Push mit dem Symbol der Instanz", async () => {
  const icon = await shownFor(async () => Response.json({ name: "Weber", color: "blue" }));
  expect(icon).toBe("/icons/blue/icon-192.png");
});

it("zeigt ihn auch, wenn der Server nicht antwortet", async () => {
  expect(await shownFor(async () => Promise.reject(new Error("weg")))).toBe("/icon-192.png");
});
