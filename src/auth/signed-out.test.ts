import { afterEach, describe, expect, it, vi } from "vitest";
import { askSession, catchUpSignOut, signIn, signOut } from "./auth";
import { startSso } from "./sso";

type Answer = () => Promise<Response>;
const ok: Answer = async () => Response.json({ success: true });
const away: Answer = () => Promise.reject(new Error("weg"));

/** Der Server: was er antwortet, und in welcher Reihenfolge er gefragt wurde. */
const serve = (own: { signOut?: Answer; signIn?: Answer; session?: string | null }) => {
  const asked: [string, unknown?][] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = url.replace("/api/auth/", "");
    asked.push(init?.body ? [path, JSON.parse(String(init.body))] : [path]);
    if (path === "sign-out") return (own.signOut ?? ok)();
    if (path === "get-session") {
      return Response.json(own.session ? { session: { id: own.session }, user: {} } : null);
    }
    return (own.signIn ?? (async () => Response.json({ status: "ok" })))();
  });
  return asked;
};

const signOutOffline = async (session = "s1") => {
  serve({ session, signOut: away });
  await askSession();
  await signOut();
};

const credentials = { email: "anna@firma.test", password: "x" };
const signInAnna = () => signIn(credentials.email, credentials.password);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("ein Abmelden, das den Server nicht erreicht hat", () => {
  it("bleibt gemerkt, bis es gelingt, und nennt die Sitzung, die gemeint war", async () => {
    await signOutOffline();
    serve({ signOut: away });
    expect(await catchUpSignOut()).toBe(false);
    serve({ signOut: async () => new Response("", { status: 503 }) });
    expect(await catchUpSignOut()).toBe(false);
    const asked = serve({});
    expect(await catchUpSignOut()).toBe(true);
    expect(await catchUpSignOut()).toBe(true);
    expect(asked).toEqual([["sign-out", { session: "s1" }]]);
  });

  it("nennt nach einer Anmeldung deren Sitzung, auch wenn das Netz gleich danach weg ist", async () => {
    serve({ signIn: async () => Response.json({ status: "ok", session: "s2" }) });
    await signInAnna();
    serve({ signOut: away });
    await signOut();
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([["sign-out", { session: "s2" }]]);
  });

  it("gibt es nicht, wenn der Server geantwortet hat", async () => {
    serve({ session: "s1" });
    await askSession();
    await signOut();
    const asked = serve({});
    expect(await catchUpSignOut()).toBe(true);
    expect(asked).toEqual([]);
  });

  it("wartet nicht länger als fünf Sekunden auf den Server", async () => {
    await signOutOffline();
    const limits = vi.spyOn(AbortSignal, "timeout");
    serve({ signOut: away });
    await catchUpSignOut();
    expect(limits).toHaveBeenCalledWith(5_000);
  });

  it("wird vor der nächsten Anmeldung nachgeholt und ist mit ihr erledigt", async () => {
    await signOutOffline();
    const asked = serve({ signOut: away });
    expect(await signInAnna()).toBe("ok");
    expect(asked).toEqual([
      ["sign-out", { session: "s1" }],
      ["sign-in/stalwart", credentials],
    ]);
    const later = serve({});
    expect(await catchUpSignOut()).toBe(true);
    expect(later).toEqual([]);
  });

  it("ist auch erledigt, wenn die Anmeldung zu einem anderen Programm weiterführt", async () => {
    await signOutOffline();
    vi.stubGlobal("location", { search: "", assign: vi.fn() });
    serve({ signOut: away, signIn: async () => Response.json({ url: "/weiter" }) });
    expect(await signInAnna()).toBe("continue");
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([]);
  });

  it.each([
    ["scheitert", async () => new Response("{}", { status: 401 })],
    ["noch den Code braucht", async () => Response.json({ status: "mfa" })],
  ])("bleibt gemerkt, wenn die Anmeldung %s", async (_name, answer) => {
    await signOutOffline();
    serve({ signOut: away, signIn: answer });
    await signInAnna();
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([["sign-out", { session: "s1" }]]);
  });

  it("wird nachgeholt, bevor die Anmeldung mit dem Firmenkonto die Seite verlässt", async () => {
    await signOutOffline();
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    const asked = serve({});
    await startSso("anna@firma.test");
    expect(asked).toEqual([["sign-out", { session: "s1" }]]);
    expect(assign).toHaveBeenCalledWith("/api/auth/sign-in/sso?email=anna%40firma.test");
  });

  it("überschreibt beim Nachholen kein neueres aus einem anderen Tab", async () => {
    await signOutOffline("s1");
    const answer = Promise.withResolvers<Response>();
    serve({ signOut: () => answer.promise });
    const first = catchUpSignOut();
    await signOutOffline("s2");
    answer.resolve(Response.json({ success: true }));
    await first;
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([["sign-out", { session: "s2" }]]);
  });

  it("nennt die Sitzung, die im Browser gilt, auch nach einer neuen Anmeldung in einem anderen Tab", async () => {
    serve({ session: "s1" });
    await askSession();
    vi.resetModules();
    const otherTab = await import("./auth");
    serve({ session: "s2" });
    await otherTab.askSession();
    serve({ signOut: away });
    await signOut();
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([["sign-out", { session: "s2" }]]);
  });

  it("nennt auch die Sitzung einer Anmeldung, die zu einem anderen Programm weiterführte", async () => {
    serve({ session: "s1" });
    await askSession();
    vi.stubGlobal("location", { search: "", assign: vi.fn() });
    serve({ session: "s2", signIn: async () => Response.json({ url: "/weiter" }) });
    expect(await signInAnna()).toBe("continue");
    serve({ signOut: away });
    await signOut();
    const asked = serve({});
    await catchUpSignOut();
    expect(asked).toEqual([["sign-out", { session: "s2" }]]);
  });

  it.each([
    ["hängt", () => new Promise<never>(() => {}), 5_000],
    ["scheitert", away, 0],
  ])(
    "hält das andere Programm nicht auf, wenn die Frage nach der Sitzung %s",
    async (_name, session, ms) => {
      vi.useFakeTimers();
      const assign = vi.fn();
      vi.stubGlobal("location", { search: "", assign });
      vi.stubGlobal("fetch", (url: string) =>
        url.endsWith("get-session")
          ? session()
          : Promise.resolve(Response.json({ url: "/weiter" })),
      );
      const result = signInAnna();
      await vi.advanceTimersByTimeAsync(ms);
      expect(assign).toHaveBeenCalledWith("/weiter");
      expect(await result).toBe("continue");
    },
  );

  it.each([
    ["beim Start", "/compose?shared=1", catchUpSignOut],
    ["bei der Anmeldung danach", "/login?redirect=%2Fcompose%3Fshared%3D1", signInAnna],
  ])("lässt %s stehen, was gerade erst geteilt wurde", async (_name, path, run) => {
    await signOutOffline();
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { delete: remove });
    localStorage.setItem("kontext.recentSearches", '["von:anna"]');
    window.history.replaceState(null, "", path);
    serve({ signOut: away });
    await run();
    expect(remove).not.toHaveBeenCalled();
    expect(localStorage.getItem("kontext.recentSearches")).toBeNull();
  });

  it.each(["getNotifications", "getSubscription"] as const)(
    "beendet keine Mitteilungen der nächsten Anmeldung, wenn %s erst danach antwortet",
    async (late) => {
      await signOutOffline();
      const close = vi.fn();
      const unsubscribe = vi.fn(async () => true);
      const wake = Promise.withResolvers<void>();
      const answer = async <T>(step: string, value: T) => {
        if (step === late) await wake.promise;
        return value;
      };
      const registration = {
        getNotifications: () =>
          answer("getNotifications", late === "getNotifications" ? [{ close }] : []),
        pushManager: { getSubscription: () => answer("getSubscription", { unsubscribe }) },
      };
      vi.stubGlobal("PushManager", class {});
      vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
      vi.useFakeTimers();
      serve({ signOut: away, signIn: async () => Response.json({ status: "ok", session: "s2" }) });
      const result = signInAnna();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await result).toBe("ok");
      wake.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(close).not.toHaveBeenCalled();
      expect(unsubscribe).not.toHaveBeenCalled();
    },
  );

  it("geht ohne Speicher im Browser wie eines, das den Server fragt", async () => {
    const refuse = () => {
      throw new DOMException("gesperrt", "SecurityError");
    };
    const storage = { getItem: refuse, setItem: refuse, removeItem: refuse, clear: () => {} };
    vi.stubGlobal("localStorage", storage);
    await signOutOffline();
    const asked = serve({});
    expect(await catchUpSignOut()).toBe(true);
    expect(asked).toEqual([]);
  });
});
