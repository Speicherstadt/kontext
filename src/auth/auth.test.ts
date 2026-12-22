import { afterEach, describe, expect, it, vi } from "vitest";
import { toBase64url } from "@/lib/bytes";
import { prfInput, takeSignInSecret } from "@/lib/prf";
import { signIn, signInWithPasskey, signOut } from "./auth";

afterEach(() => vi.unstubAllGlobals());

describe("signIn", () => {
  it("tells a wrong password, too many tries and a server away apart", async () => {
    for (const [status, result] of [
      [401, "failed"],
      [429, "limited"],
      [503, "offline"],
    ] as const) {
      vi.stubGlobal("fetch", async () => new Response("{}", { status }));
      expect(await signIn("jonas@weber.test", "x"), String(status)).toBe(result);
    }
  });
});

describe("signOut", () => {
  it("überlebt das Neuladen der Seite, wenn der Server langsam antwortet", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    await signOut();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/sign-out",
      expect.objectContaining({ method: "POST", keepalive: true }),
    );
  });
});

describe("signInWithPasskey", () => {
  const options = { challenge: "AQID", rpId: "localhost", timeout: 1000 };
  const credential = {
    rawId: new Uint8Array([1]).buffer,
    response: {
      clientDataJSON: new Uint8Array([2]).buffer,
      authenticatorData: new Uint8Array([3]).buffer,
      signature: new Uint8Array([4]).buffer,
      userHandle: new Uint8Array([0, 0, 0, 7]).buffer,
    },
  };
  const withCredentials = (get: (options: CredentialRequestOptions) => Promise<unknown>) =>
    vi.stubGlobal("navigator", { ...navigator, credentials: { get } });

  it("sends the browser's answer to Stalwart's challenge to the server", async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith("/passkey-options")
        ? new Response(JSON.stringify(options))
        : new Response(JSON.stringify({ status: "ok" })),
    );
    vi.stubGlobal("fetch", fetch);
    withCredentials(async () => credential);
    expect(await signInWithPasskey()).toBe("ok");
    const [url, init] = fetch.mock.calls[1]!;
    expect(url).toBe("/api/auth/sign-in/stalwart");
    expect(JSON.parse(String(init?.body))).toEqual({
      passkey: {
        rawId: "AQ",
        response: {
          clientDataJSON: "Ag",
          authenticatorData: "Aw",
          signature: "BA",
          userHandle: "AAAABw",
        },
      },
    });
  });

  it("asks for the PRF secret in the same request, keeps it in the tab, never sends it", async () => {
    const first = new Uint8Array(32).fill(42);
    const fetch = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith("/passkey-options")
        ? new Response(JSON.stringify(options))
        : new Response(JSON.stringify({ status: "ok" })),
    );
    vi.stubGlobal("fetch", fetch);
    const get = vi.fn(async (_options: CredentialRequestOptions) => ({
      ...credential,
      getClientExtensionResults: () => ({ prf: { results: { first } } }),
    }));
    withCredentials(get);
    expect(await signInWithPasskey()).toBe("ok");
    expect(get.mock.calls[0]![0].publicKey?.extensions).toEqual({
      prf: { eval: { first: await prfInput() } },
    });
    const body = String(fetch.mock.calls[1]![1]?.body);
    expect(body).not.toContain(toBase64url(first));
    expect(body).not.toContain(JSON.stringify([...first]));
    expect(Object.keys(JSON.parse(body).passkey)).toEqual(["rawId", "response"]);
    expect(takeSignInSecret()).toEqual({ credentialId: "AQ", output: first });
  });

  it("signs in as before with a passkey without PRF, and holds nothing", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/passkey-options")
        ? new Response(JSON.stringify(options))
        : new Response(JSON.stringify({ status: "ok" })),
    );
    withCredentials(async () => ({ ...credential, getClientExtensionResults: () => ({}) }));
    expect(await signInWithPasskey()).toBe("ok");
    expect(takeSignInSecret()).toBeNull();
  });

  it("holds no secret when the sign-in fails", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/passkey-options")
        ? new Response(JSON.stringify(options))
        : new Response("{}", { status: 401 }),
    );
    withCredentials(async () => ({
      ...credential,
      getClientExtensionResults: () => ({ prf: { results: { first: new Uint8Array(32) } } }),
    }));
    expect(await signInWithPasskey()).toBe("failed");
    expect(takeSignInSecret()).toBeNull();
  });

  it("calls a closed dialog cancelled, and asks nothing of the server then", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(options)));
    vi.stubGlobal("fetch", fetch);
    withCredentials(async () => {
      throw new DOMException("closed", "NotAllowedError");
    });
    expect(await signInWithPasskey()).toBe("cancelled");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("says so when the server offers no challenge (Stalwart before 1.1.0)", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
    expect(await signInWithPasskey()).toBe("no-passkeys");
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
    expect(await signInWithPasskey()).toBe("offline");
  });
});
