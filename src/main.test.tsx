import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Auth } from "@/auth/auth";

/** `use` ist `useAuth` der gerade geladenen Seite: Jedes `load` beginnt mit neuen Modulen. */
const auth: { current: Auth | null; use: () => Auth | null } = { current: null, use: () => null };
const frame = vi.hoisted(() => ({ signOut: vi.fn(async () => {}) }));
const kept = vi.hoisted(() => ({ lock: vi.fn(async () => {}), forget: vi.fn(async () => {}) }));

// Der erste Test übersetzt alles, was main.tsx lädt; auf einem ausgelasteten Rechner dauert das.
vi.setConfig({ testTimeout: 20_000 });

vi.mock("@/demo/install", () => ({}));
vi.mock("@/features/documents/frame-store", () => ({ signOutFrame: frame.signOut }));
vi.mock("@/features/pgp/kept-unlocked", () => ({ lockKept: kept.lock, forgetKept: kept.forget }));

const channels = new Set<FakeChannel>();
/** Der Kanal zwischen den Tabs: Was dieser sagt, steht in `posted`. */
class FakeChannel extends EventTarget {
  posted: unknown[] = [];
  constructor(readonly name: string) {
    super();
    channels.add(this);
  }
  postMessage(data: unknown) {
    this.posted.push(data);
  }
}
const signOutChannel = () => [...channels].find(({ name }) => name === "kontext.signed-out");

const never = () => new Promise<never>(() => {});
const answers = {
  session: async () => Response.json({ user: {} }),
  signOut: async (): Promise<Response> => Response.json({ success: true }),
  jmap: async () => new Response("{}", { status: 401 }),
};
/** Wonach die Seite den Server zur Anmeldung gefragt hat, seit dem letzten `serve`. */
const asked: string[] = [];
const serve = (own: Partial<typeof answers> = {}) => {
  const now = { ...answers, ...own };
  asked.length = 0;
  vi.stubGlobal("fetch", (url: string) => {
    if (url.startsWith("/api/auth/")) asked.push(url.replace("/api/auth/", ""));
    if (url.includes("get-session")) return now.session();
    return url.includes("sign-out") ? now.signOut() : now.jmap();
  });
};

const location = window.location;
const { pushState, replaceState } = window.history;
const reload = vi.fn();
/** jsdom lädt nicht neu; das Übrige der Adresse bleibt, wie es ist. */
const watchReload = () =>
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new Proxy({} as Location, {
      get: (_, key) => {
        if (key === "reload") return reload;
        if (key === "assign") return () => undefined;
        return Reflect.get(location, key, location);
      },
    }),
  });

const rootElement = () => document.getElementById("root")!;

const App = () => {
  auth.current = auth.use();
  return (
    <button type="button" onClick={() => void auth.current?.logout()}>
      Abmelden
    </button>
  );
};

/** Zwei Seiten statt aller Routen: Hier zählt, was main.tsx beim An- und Abmelden tut. */
const testRoutes = async () => {
  const { createRootRoute, createRoute, Outlet } = await import("@tanstack/react-router");
  auth.use = (await import("@/auth/auth")).useAuth;
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  return { routeTree: root.addChildren([page("/mail", App), page("/login", () => <p>Login</p>)]) };
};

/** Lädt die Seite (neu): neue Module, ein leeres Dokument, dieselbe Adresse. */
const load = async (path?: string) => {
  vi.resetModules();
  vi.doMock("./routeTree.gen", testRoutes);
  if (path) window.history.replaceState(null, "", path);
  Object.assign(document.body, { hidden: false, innerHTML: '<div id="root"></div>' });
  await act(async () => void (await import("./main")));
};

const signOut = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Abmelden" }));
};

beforeEach(() => {
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  vi.stubGlobal("scrollTo", () => undefined);
  // Ein Browser-Tab, keine installierte App.
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  watchReload();
  serve();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  channels.clear();
  auth.current = null;
  sessionStorage.clear();
  localStorage.clear();
  // Der Router hängt sich hier ein: Sonst folgten die Seiten von vorher jeder neuen Adresse.
  Object.assign(window.history, { pushState, replaceState });
  Object.defineProperty(window, "location", { configurable: true, value: location });
});

describe("Abmelden", () => {
  it("räumt die Seite ab und lädt sie neu", async () => {
    await load("/mail");
    await signOut();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(rootElement().childElementCount).toBe(0);
    expect(frame.signOut).toHaveBeenCalledOnce();
    expect(kept.lock).toHaveBeenCalledOnce();
  });

  it.each([
    ["Dokumente scheitert", () => frame.signOut.mockRejectedValue(new Error("weg"))],
    ["Dokumente hängt", () => frame.signOut.mockImplementation(never)],
    ["das Sperren scheitert", () => kept.lock.mockRejectedValue(new Error("weg"))],
    ["das Sperren hängt", () => kept.lock.mockImplementation(never)],
    ["der Server nicht da ist", () => serve({ signOut: () => Promise.reject(new Error("weg")) })],
    ["der Server hängt", () => serve({ signOut: never })],
  ])("lädt auch neu, wenn %s", async (_name, arrange) => {
    await load("/mail");
    arrange();
    const button = await screen.findByRole("button", { name: "Abmelden" });
    vi.useFakeTimers();
    fireEvent.click(button);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reload).toHaveBeenCalled();
    expect(rootElement().childElementCount).toBe(0);
  });

  it("startet danach abgemeldet, auch wenn der Server die Sitzung noch kennt", async () => {
    serve({ signOut: () => Promise.reject(new Error("weg")) });
    await load("/mail");
    await signOut();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).toBeNull();
    expect(kept.forget).toHaveBeenCalled();
    // Die anderen Tabs wissen es schon; bis hierher kann dort jemand Neues angemeldet sein.
    expect([...channels].at(-1)?.posted).toEqual([]);
    // Nur dieses eine Mal: Danach gilt wieder, was der Server sagt.
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).not.toBeNull();
  });

  it("speichert vorher die offene Mail, solange die Sitzung noch gilt", async () => {
    await load("/mail");
    const button = await screen.findByRole("button", { name: "Abmelden" });
    const { registerDraftFlush } = await import("@/lib/draft-flush");
    const save = Promise.withResolvers<void>();
    const flush = vi.fn(() => save.promise);
    registerDraftFlush(flush);
    fireEvent.click(button);
    await vi.waitFor(() => expect(flush).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    save.resolve();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("sagt es den anderen Tabs", async () => {
    await load("/mail");
    await signOut();
    await vi.waitFor(() => expect(signOutChannel()?.posted).toHaveLength(1));
  });

  it("vergisst vorher, was der Browser zum Konto gespeichert hat, auch wenn das hängt", async () => {
    vi.stubGlobal("caches", { delete: never });
    await load("/mail");
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    const button = await screen.findByRole("button", { name: "Abmelden" });
    vi.useFakeTimers();
    fireEvent.click(button);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reload).toHaveBeenCalled();
    expect(localStorage.getItem("kontext.recentSearches")).toBeNull();
  });

  it("vergisst es sofort, nicht erst mit der Antwort des Servers", async () => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { delete: remove });
    serve({ signOut: never });
    await load("/mail");
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    await signOut();
    expect(localStorage.getItem("kontext.recentSearches")).toBeNull();
    expect(remove).toHaveBeenCalledWith("kontext-share");
    expect(reload).not.toHaveBeenCalled();
  });

  it("zeigt nichts mehr, während der Speicher noch aufräumt", async () => {
    vi.stubGlobal("caches", { delete: never });
    await load("/mail");
    await signOut();
    await vi.waitFor(() => expect(rootElement().childElementCount).toBe(0));
    expect(reload).not.toHaveBeenCalled();
  });

  it("wechselt in der Demo die Person, ohne deren Daten neu zu beginnen", async () => {
    vi.stubEnv("MODE", "demo");
    await load("/#/mail");
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    await signOut();
    await vi.waitFor(() => expect(kept.lock).toHaveBeenCalled());
    await vi.waitFor(() => expect(auth.current).not.toBeNull());
    expect(reload).not.toHaveBeenCalled();
    expect(rootElement().childElementCount).toBeGreaterThan(0);
    expect(localStorage.getItem("kontext.recentSearches")).toBe('["von:anna"]');
  });
});

describe("ein wartendes Löschen eines Termins beim Ende der Anmeldung", () => {
  /** Plant ein Löschen in der geladenen Seite; `run` ist die Anfrage an den Server. */
  const pendingDeletion = async (run: () => Promise<unknown>) => {
    const { scheduleDeletion } = await import("./features/calendar/pending-delete");
    scheduleDeletion({ hides: () => true, run, onStart: () => undefined });
  };

  it("sperrt den Schlüssel auch, wenn das Löschen beim Abmelden hängt", async () => {
    await load("/mail");
    const button = await screen.findByRole("button", { name: "Abmelden" });
    vi.useFakeTimers();
    await pendingDeletion(never);
    fireEvent.click(button);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reload).toHaveBeenCalled();
    expect(frame.signOut).toHaveBeenCalledOnce();
    expect(kept.lock).toHaveBeenCalledOnce();
  });

  it("hält das Neuladen nicht mit einer Nachfrage auf, wenn ein anderer Tab abmeldet", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    await pendingDeletion(never);
    const asks: boolean[] = [];
    reload.mockImplementation(() => {
      const unload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unload);
      asks.push(unload.defaultPrevented);
    });
    await act(async () => {
      signOutChannel()!.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    });
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(asks).toEqual([false]);
  });
});

describe("Abmelden, das den Server nicht erreicht hat", () => {
  const known = async () => Response.json({ session: { id: "s1" }, user: {} });
  const away = () => Promise.reject(new Error("weg"));

  /** Meldet ohne Netz ab und beginnt danach einen neuen Tab. */
  const startAfter = async (next: Partial<typeof answers>) => {
    serve({ session: known, signOut: away });
    await load("/mail");
    await signOut();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    sessionStorage.clear();
    serve(next);
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
  };

  it("holt der nächste Start nach, bevor er nach der Sitzung fragt", async () => {
    const asked: string[] = [];
    await startAfter({
      signOut: async () => {
        asked.push("sign-out");
        return Response.json({ success: true });
      },
      session: async () => {
        asked.push("session");
        return Response.json(null);
      },
    });
    expect(asked).toEqual(["sign-out", "session"]);
  });

  it("zeigt weiter die Anmeldung, solange es nicht gelingt", async () => {
    await startAfter({ session: known, signOut: away });
    expect(auth.current?.client).toBeNull();
  });

  it("gilt schon, während das Abmelden noch auf Dokumente wartet", async () => {
    serve({ session: known });
    await load("/mail");
    frame.signOut.mockImplementation(never);
    await signOut();
    // Der Tab geht zu, bevor es weitergeht; der nächste beginnt ohne Netz.
    serve({ session: known, signOut: away });
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).toBeNull();
  });

  it("vergisst beim Nachholen, was ein anderer Tab danach noch zum Konto gespeichert hat", async () => {
    serve({ session: known });
    await load("/mail");
    frame.signOut.mockImplementation(never);
    await signOut();
    // Der Tab geht zu, bevor er es den anderen sagt: Einer von ihnen arbeitet noch weiter.
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { delete: remove });
    serve({ session: async () => Response.json(null) });
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(asked).toEqual(["sign-out", "get-session"]);
    expect(localStorage.getItem("kontext.recentSearches")).toBeNull();
    expect(remove).toHaveBeenCalledWith("kontext-share");
  });

  it("beginnt auch, wenn das Vergessen dabei hängt", async () => {
    localStorage.setItem("kontext.sign-out-open", "s1");
    vi.stubGlobal("caches", { delete: never });
    serve({ session: async () => Response.json(null) });
    vi.useFakeTimers();
    const start = load("/mail");
    await vi.advanceTimersByTimeAsync(20_000);
    vi.useRealTimers();
    await start;
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).toBeNull();
  });

  it("lässt die Einträge ohne ein offenes Abmelden stehen", async () => {
    serve({ session: known });
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    expect(localStorage.getItem("kontext.recentSearches")).toBe('["von:anna"]');
  });

  it("gilt auch für einen Tab, der gerade nach der Sitzung fragt", async () => {
    const answer = Promise.withResolvers<Response>();
    serve({ session: () => answer.promise, signOut: away });
    const start = load("/mail");
    await vi.waitFor(() => expect(asked).toContain("get-session"));
    localStorage.setItem("kontext.sign-out-open", "s1");
    answer.resolve(await known());
    await start;
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).toBeNull();
  });

  it("lässt eine Anmeldung gelten, die inzwischen dazukam", async () => {
    await startAfter({ session: async () => Response.json({ session: { id: "s2" }, user: {} }) });
    expect(auth.current?.client).not.toBeNull();
  });
});

describe("Ende der Sitzung anderswo", () => {
  it("lädt neu, wenn der Server die Sitzung nicht mehr kennt", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    await auth.current?.client?.getSession().catch(() => undefined);
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(kept.forget).toHaveBeenCalled();
    expect(rootElement().childElementCount).toBe(0);
  });

  it("lädt neu, wenn ein anderer Tab abmeldet", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(rootElement().childElementCount).toBe(0);
  });

  it("speichert im anderen Tab die offene Mail zu Ende, bevor er neu lädt", async () => {
    await load("/mail");
    (await screen.findByRole("button", { name: "Abmelden" })).focus();
    const { registerDraftFlush } = await import("@/lib/draft-flush");
    const save = Promise.withResolvers<void>();
    registerDraftFlush(() => save.promise);
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    expect(document.body.hidden).toBe(true);
    expect(document.activeElement).toBe(document.body);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    save.resolve();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("startet auch im anderen Tab abgemeldet, wenn der Server die Sitzung noch kennt", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).toBeNull();
  });

  it("überlässt das Aufräumen dem Tab, der abgemeldet hat", async () => {
    // Einen Tab im Hintergrund hält der Browser mittendrin an. Macht er später weiter, gehören die
    // Einträge und die Mitteilungen schon einer neuen Anmeldung.
    const unsubscribe = vi.fn(async () => true);
    const registration = {
      getNotifications: async () => [],
      pushManager: { getSubscription: async () => ({ unsubscribe }) },
    };
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("navigator", {
      userAgent: navigator.userAgent,
      language: navigator.language,
      languages: navigator.languages,
      serviceWorker: { getRegistration: async () => registration },
    });
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    localStorage.setItem("kontext.recentSearches", '["von:jonas"]');
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(localStorage.getItem("kontext.recentSearches")).toBe('["von:jonas"]');
  });

  it("lädt nach einer beendeten Sitzung auch neu, wenn das Vergessen des Schlüssels hängt", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    kept.forget.mockImplementation(never);
    vi.useFakeTimers();
    void auth.current?.client?.getSession().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reload).toHaveBeenCalled();
  });

  it("sagt es den anderen Tabs, wenn der Server die Sitzung nicht mehr kennt", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    await auth.current?.client?.getSession().catch(() => undefined);
    await vi.waitFor(() => expect(signOutChannel()?.posted).toEqual(["session-ended"]));
  });

  it("sagt es den anderen Tabs, wenn eine neue Seite ohne Sitzung beginnt", async () => {
    serve({ session: async () => Response.json(null) });
    await load("/login");
    expect(signOutChannel()?.posted).toEqual(["session-ended"]);
  });

  it.each([
    ["nicht zu erreichen ist", () => Promise.reject(new Error("weg"))],
    ["gerade nicht kann", async () => new Response("", { status: 503 })],
  ])("lässt die anderen Tabs in Ruhe, wenn der Server beim Start %s", async (_name, session) => {
    serve({ session });
    await load("/login");
    expect(signOutChannel()?.posted).toEqual([]);
  });

  it("fragt nach dem Ende in einem anderen Tab den Server, wer angemeldet ist", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "session-ended" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(rootElement().childElementCount).toBe(0);
    await load();
    await screen.findByRole("button", { name: "Abmelden" });
    expect(auth.current?.client).not.toBeNull();
  });

  it("lädt eine Seite ohne Anmeldung nicht neu, wenn noch eine ohne Sitzung beginnt", async () => {
    // Sonst sagten es sich zwei solche Tabs immer wieder: Jeder neue Start ist eine Nachricht.
    serve({ session: async () => Response.json(null) });
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "session-ended" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
  });

  it("lässt die Demo stehen, wenn sie in einem anderen Tab beginnt", async () => {
    vi.stubEnv("MODE", "demo");
    await load("/#/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "session-ended" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(rootElement().childElementCount).toBeGreaterThan(0);
  });

  it("beginnt nach einer Anmeldung nicht neu, wenn die Seite vorher kein Konto kannte", async () => {
    serve({ session: async () => Response.json(null) });
    await load("/login");
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "session-ended" }));
    window.history.pushState(null, "", "/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    expect(reload).not.toHaveBeenCalled();
  });

  it("lässt eine öffentliche Seite im anderen Tab stehen", async () => {
    await load("/login");
    signOutChannel()?.dispatchEvent(new MessageEvent("message", { data: "signed-out" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    // Von dort in die App, etwa über eine angeklickte Mitteilung: Dann beginnt die Seite neu.
    window.history.pushState(null, "", "/mail");
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(rootElement().childElementCount).toBe(0);
  });
});

describe("Zurück zu einer Seite, die der Browser aufgehoben hat", () => {
  const comeBack = (persisted: boolean) =>
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted }));

  it("lädt die App neu, denn angemeldet kann inzwischen jemand anderes sein", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    comeBack(false);
    expect(reload).not.toHaveBeenCalled();
    comeBack(true);
    // Nicht „once“: Im Test hören auch die Seiten von vorher noch zu, das Fenster ist dasselbe.
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(rootElement().childElementCount).toBe(0);
  });

  it("speichert zuerst die offene Mail, ohne die Seite noch zu zeigen", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    const { registerDraftFlush } = await import("@/lib/draft-flush");
    const save = Promise.withResolvers<void>();
    const flush = vi.fn(() => save.promise);
    registerDraftFlush(flush);
    comeBack(true);
    expect(flush).toHaveBeenCalledOnce();
    expect(document.body.hidden).toBe(true);
    save.resolve();
    await vi.waitFor(() => expect(rootElement().childElementCount).toBe(0));
    expect(reload).toHaveBeenCalled();
  });

  it("nimmt keine Tastenkürzel mehr an, während sie speichert", async () => {
    await load("/mail");
    await screen.findByRole("button", { name: "Abmelden" });
    const { registerDraftFlush } = await import("@/lib/draft-flush");
    const save = Promise.withResolvers<void>();
    registerDraftFlush(() => save.promise);
    // Hier hören alle Kürzel zu (use-shortcuts.ts, undo.ts, use-print-key.ts).
    const shortcut = vi.fn();
    document.addEventListener("keydown", shortcut);
    fireEvent.keyDown(document.body, { key: "z" });
    expect(shortcut).toHaveBeenCalledOnce();
    comeBack(true);
    fireEvent.keyDown(document.body, { key: "z" });
    expect(shortcut).toHaveBeenCalledOnce();
    document.removeEventListener("keydown", shortcut);
    save.resolve();
    await vi.waitFor(() => expect(rootElement().childElementCount).toBe(0));
  });

  it("lässt eine öffentliche Seite stehen", async () => {
    await load("/login");
    comeBack(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    // Von dort in die App beginnt sie neu, wie nach einer Nachricht aus einem anderen Tab.
    window.history.pushState(null, "", "/mail");
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });
});
