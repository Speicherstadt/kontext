/** Was die App tut, wenn der Server eine zweite Stufe verlangt: beim Anmelden für Dokumente und im Betrieb. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createJmapClient } from "@/jmap/client";
import { SECOND_STEP_REQUIRED } from "@/lib/second-step-required";
import { signIn } from "./auth";

const refused = (status = 403) =>
  Response.json({ error: "Zweite Stufe", code: SECOND_STEP_REQUIRED }, { status });

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Anmelden für Dokumente ohne zweite Stufe", () => {
  const SEARCH = "?client_id=dokumente&sig=x&ba_param=client_id";

  it("meldet erst nur an Kontext an und behält den Auftrag für die Einrichtung", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return body.oauth_query ? refused() : Response.json({ status: "ok", session: "s2" });
    });
    const assign = vi.fn();
    vi.stubGlobal("location", { search: SEARCH, assign });
    expect(await signIn("anna@firma.test", "geheim")).toBe("continue");
    expect(bodies.map(({ oauth_query }) => Boolean(oauth_query))).toEqual([true, false]);
    expect(assign.mock.calls).toEqual([[`/second-step${SEARCH}`]]);
  });

  it("bleibt bei jedem anderen Nein stehen", async () => {
    const send = vi.fn(async () => Response.json({ error: "x" }, { status: 401 }));
    vi.stubGlobal("fetch", send);
    vi.stubGlobal("location", { search: SEARCH, assign: vi.fn() });
    expect(await signIn("anna@firma.test", "falsch")).toBe("failed");
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("JMAP mit gesperrter Sitzung", () => {
  const ask = async (response: Response) => {
    const onSecondStepRequired = vi.fn();
    const client = createJmapClient({
      origin: "http://localhost",
      fetch: (async () => response) as unknown as typeof fetch,
      onSecondStepRequired,
    });
    await expect(client.fetchSession()).rejects.toThrow();
    return onSecondStepRequired;
  };

  it("führt zur Einrichtung, auch wenn der Stichtag nicht lesbar ist", async () => {
    expect(await ask(refused())).toHaveBeenCalledOnce();
    expect(await ask(refused(503))).toHaveBeenCalledOnce();
  });

  it("tut das bei keinem anderen 403", async () => {
    expect(await ask(Response.json({ type: "forbidden" }, { status: 403 }))).not.toHaveBeenCalled();
    expect(await ask(new Response("nein", { status: 403 }))).not.toHaveBeenCalled();
  });
});
