import { afterEach, describe, expect, it, vi } from "vitest";
import { subscribeToPush } from "./push";

afterEach(() => vi.unstubAllGlobals());

describe("subscribeToPush", () => {
  it("gives the browser the server's key as bytes, whatever its length and alphabet", async () => {
    // RFC 4648 §5: „-“ und „_“ statt „+“ und „/“, ohne Auffüllen.
    const keys: [string, number[]][] = [
      ["-_8", [0xfb, 0xff]],
      ["-_8A", [0xfb, 0xff, 0]],
      ["-_8AAQ", [0xfb, 0xff, 0, 1]],
    ];
    for (const [publicKey, bytes] of keys) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ publicKey })),
      );
      const subscribe = vi.fn(async (_options: { applicationServerKey: Uint8Array }) => ({
        toJSON: () => ({}),
      }));
      const pushManager = { getSubscription: async () => null, subscribe };
      await subscribeToPush({ pushManager } as unknown as ServiceWorkerRegistration);
      expect([...subscribe.mock.calls[0]![0].applicationServerKey]).toEqual(bytes);
    }
  });
});
