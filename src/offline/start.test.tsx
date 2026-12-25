/** main.tsx in der installierten App (#421): Was ein Start ohne Netz zeigt und was das Gerät leert. */
import { useQueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Auth } from "@/auth/auth";
import { memoryStore } from "@/lib/fixtures/offline-store";
import { type Change, changeOf, planSave } from "@/lib/offline-copy";

vi.setConfig({ testTimeout: 20_000 });

const memory = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof memoryStore> }));
vi.mock("@/lib/offline-store", () => ({
  indexedDbOfflineStore: () => ({
    read: () => memory.current.store.read(),
    update: (decide: never) => memory.current.store.update(decide),
  }),
}));
vi.mock("@/features/documents/frame-store", () => ({ signOutFrame: async () => {} }));
vi.mock("@/features/pgp/kept-unlocked", () => ({
  lockKept: async () => {},
  forgetKept: async () => {},
}));
const goToSetup = vi.hoisted(() => vi.fn());
vi.mock("@/features/second-step/go-to-setup", () => ({ goToSetup }));

const auth: { current: Auth | null; use: () => Auth | null } = { current: null, use: () => null };
const reload = vi.fn();
const location = window.location;
const { pushState, replaceState } = window.history;

/** Wie in main.test.tsx: `useAuth` der gerade geladenen Seite. */
const Mail = () => {
  auth.current = auth.use();
  const mail = useQueryClient().getQueryData<{ subject: string }>(["me", "email", "m1"]);
  return (
    <button type="button" onClick={() => void auth.current?.logout()}>
      {auth.current?.client ? `Mail: ${mail?.subject ?? "fehlt"}` : "Anmeldung"}
    </button>
  );
};

const testRoutes = async () => {
  const { createRootRoute, createRoute, Outlet } = await import("@tanstack/react-router");
  auth.use = (await import("@/auth/auth")).useAuth;
  const root = createRootRoute({ component: Outlet });
  const page = createRoute({ getParentRoute: () => root, path: "/mail", component: Mail });
  return { routeTree: root.addChildren([page]) };
};

const load = async () => {
  vi.resetModules();
  vi.doMock("@/routeTree.gen", testRoutes);
  window.history.replaceState(null, "", "/mail");
  Object.assign(document.body, { hidden: false, innerHTML: '<div id="root"></div>' });
  await act(async () => void (await import("@/main")));
  return (await screen.findByRole("button")).textContent;
};

const noNet = () => Promise.reject(new TypeError("Failed to fetch"));
const serve = (session: () => Promise<Response>, jmap: () => Promise<Response> = noNet) =>
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("get-session") ? session() : url.startsWith("/api/") ? noNet() : jmap(),
  );
const signedInAs = (id: string) => async () => Response.json({ session: { id }, user: {} });

const SESSION = {
  username: "jonas@x.test",
  accounts: { me: {} },
  apiUrl: "/jmap/",
  downloadUrl: "/d",
  uploadUrl: "/u",
  eventSourceUrl: "/e",
  state: "1",
  primaryAccounts: {},
};

/** Was ein früherer Start mit Netz auf dem Gerät gelassen hat. */
const keep = (minutes = 0, duty: object = { from: null, locked: false, secondStep: null }) => {
  const now = Date.now();
  const changes = [
    changeOf(["session"], SESSION, now),
    changeOf(["company", "idle-logout"], minutes, now),
    changeOf(["second-step"], duty, now),
    changeOf(["me", "mailboxes"], [{ id: "in", role: "inbox" }], now),
    changeOf(["me", "email", "m1"], { id: "m1", mailboxIds: { in: true }, subject: "Lohn" }, now),
  ].filter((change): change is Change => change !== null);
  const index = { version: 1, session: "s1", at: now, entries: [] };
  void memory.current.store.update(() => planSave(index, changes, now));
  localStorage.setItem("kontext.session", "s1");
};

beforeEach(() => {
  memory.current = memoryStore();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  // Die Seiten der Tests davor sollen nichts hören.
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("scrollTo", () => undefined);
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new Proxy({} as Location, {
      get: (_, key) => (key === "reload" ? reload : Reflect.get(location, key, location)),
    }),
  });
});

afterEach(async () => {
  // Endet auch die Beobachtung der Verbindung: Jede Seite hier teilt sich dasselbe Fenster.
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  auth.current = null;
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(window.history, { pushState, replaceState });
  Object.defineProperty(window, "location", { configurable: true, value: location });
});

const isEmpty = () => memory.current.state.values.size === 0;

describe("Start der installierten App", () => {
  it.each([
    ["ohne Netz", noNet],
    ["bei einem Fehler des Servers", async () => new Response("", { status: 503 })],
  ])("zeigt %s, was auf dem Gerät liegt", async (_name, session) => {
    keep();
    serve(session);
    expect(await load()).toBe("Mail: Lohn");
    expect(isEmpty()).toBe(false);
    await expect(auth.current?.client?.getSession()).resolves.toMatchObject({ state: "1" });
    await expect(auth.current?.client?.call("Email/set", {})).rejects.toMatchObject({
      name: "OfflineError",
    });
  });

  it("zeigt ohne Kopie wie bisher die Anmeldung", async () => {
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
  });

  it("wartet ohne Kopie auf einen langsamen Server, statt zur Anmeldung zu schicken", async () => {
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url.includes("get-session")
        ? new Promise<Response>((resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            setTimeout(() => resolve(Response.json({ session: { id: "s1" }, user: {} })), 6_000);
          })
        : noNet(),
    );
    expect(await load()).toBe("Mail: fehlt");
  });

  it("startet auch, wenn der Speicher des Geräts nie antwortet", async () => {
    vi.spyOn(memory.current.store, "read").mockReturnValue(new Promise(() => {}));
    localStorage.setItem("kontext.session", "s1");
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
  });

  it("zeigt im Browser-Tab nichts davon", async () => {
    keep();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
  });

  it("meldet ab, wenn die Zeit ohne Eingabe inzwischen um ist", async () => {
    keep(15);
    localStorage.setItem("kontext.lastActive", String(Date.now() - 16 * 60_000));
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
    expect(isEmpty()).toBe(true);
    expect(localStorage.getItem("kontext.sign-out-open")).toBe("s1");
  });

  it("auch, wenn das Leeren hängt", async () => {
    keep(15);
    localStorage.setItem("kontext.lastActive", String(Date.now() - 16 * 60_000));
    vi.spyOn(memory.current.store, "update").mockReturnValue(new Promise(() => {}));
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
  });

  it("bleibt innerhalb dieser Zeit angemeldet", async () => {
    keep(15);
    localStorage.setItem("kontext.lastActive", String(Date.now() - 14 * 60_000));
    serve(noNet);
    expect(await load()).toBe("Mail: Lohn");
  });

  it("zeigt nach einem Abmelden ohne Netz nichts mehr", async () => {
    keep();
    localStorage.setItem("kontext.sign-out-open", "s1");
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
    expect(isEmpty()).toBe(true);
  });

  it.each([
    ["die Sitzung abgelaufen ist", async () => Response.json(null)],
    ["jemand anderes angemeldet ist", signedInAs("s2")],
  ])("leert das Gerät, wenn %s", async (_name, session) => {
    keep();
    serve(session);
    expect(await load()).not.toContain("Lohn");
    await vi.waitFor(() => expect(isEmpty()).toBe(true));
  });

  it("leert auch im Browser-Tab, was von einer beendeten Sitzung übrig ist", async () => {
    keep();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    serve(async () => Response.json(null));
    await load();
    await vi.waitFor(() => expect(isEmpty()).toBe(true));
  });
});

describe("Pflicht zur zweiten Stufe", () => {
  const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

  it("leert das Gerät, sobald der Server die Sitzung sperrt, bevor es zur Einrichtung geht", async () => {
    keep();
    const locked = { error: "gesperrt", code: "second-step-required" };
    serve(signedInAs("s1"), async () => Response.json(locked, { status: 403 }));
    const atSetup = vi.fn();
    goToSetup.mockImplementation(() => atSetup(isEmpty()));
    await load();
    await auth.current?.client?.getSession().catch(() => undefined);
    await vi.waitFor(() => expect(atSetup).toHaveBeenCalled());
    expect(atSetup).toHaveBeenCalledWith(true);
    // Und wer danach das Netz trennt, sieht nichts.
    cleanup();
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
  });

  it.each([
    ["der Stichtag ohne Netz verging", { from: inHours(-1), locked: false, secondStep: null }],
    ["sie schon gesperrt war", { from: inHours(-1), locked: true, secondStep: null }],
  ])("zeigt nichts mehr, wenn %s", async (_name, duty) => {
    keep(0, duty);
    serve(noNet);
    expect(await load()).toBe("Anmeldung");
    expect(isEmpty()).toBe(true);
  });

  it.each([
    ["vor dem Stichtag", { from: inHours(1), locked: false, secondStep: null }],
    ["mit zweiter Stufe angemeldet", { from: inHours(-1), locked: false, secondStep: "code" }],
  ])("liest %s weiter ohne Netz", async (_name, duty) => {
    keep(0, duty);
    serve(noNet);
    expect(await load()).toBe("Mail: Lohn");
  });
});

describe("während die App offen ist", () => {
  it("gehört das Gerät nach einer neuen Anmeldung gleich der neuen Sitzung", async () => {
    keep();
    serve(noNet);
    await load();
    // Das Netz ist wieder da, bemerkt hat die App es noch nicht.
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("sign-in/stalwart")
        ? Response.json({ status: "ok", session: "s2" })
        : Promise.reject(new TypeError("Failed to fetch")),
    );
    await act(async () => void (await auth.current?.login("jonas@x.test", "pw", "123456")));
    await vi.waitFor(() => expect(memory.current.state.index?.session).toBe("s2"));
    expect(isEmpty()).toBe(true);
  });

  it("leert ein 401 das Gerät", async () => {
    keep();
    serve(signedInAs("s1"), async () => new Response("", { status: 401 }));
    await load();
    expect(isEmpty()).toBe(false);
    await auth.current?.client?.getSession().catch(() => undefined);
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(isEmpty()).toBe(true);
  });

  it("leert das Abmelden das Gerät, auch ohne Netz", async () => {
    keep();
    serve(noNet);
    await load();
    fireEvent.click(screen.getByRole("button"));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(isEmpty()).toBe(true);
  });
});
