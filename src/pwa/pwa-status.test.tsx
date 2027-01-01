import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDraftFlush } from "@/lib/draft-flush";

type Options = {
  onNeedReload?: () => void;
  onRegisteredSW?: (url: string, registration?: EventTarget) => void;
};
const registered: Options[] = [];

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: (options: Options) => {
    registered.push(options);
    return { needRefresh: [true, () => undefined], offlineReady: [false, () => undefined] };
  },
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => undefined }));

const { PwaStatus } = await import("./pwa-status");

// jsdom kennt keine Service Worker.
beforeEach(() => {
  const value = Object.assign(new EventTarget(), { controller: {} });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("PwaStatus", () => {
  // „Neu laden“ in einem anderen Tab gibt diesen an den neuen Worker. Das melden der Browser
  // (controllerchange) und, wenn es die Version auch bemerkt hat, vite-plugin-pwa (onNeedReload;
  // vite-plugin-pwa 2.0.0 src/client/build/register.ts, showSkipWaitingPrompt).
  it("speichert offene Entwürfe einmal, bevor ein Update aus einem anderen Tab diesen neu lädt", async () => {
    const order: string[] = [];
    const reload = vi.fn(() => order.push("reload"));
    const location = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...location, reload },
    });
    const unregister = registerDraftFlush(async () => {
      order.push("save");
    });
    try {
      render(<PwaStatus />);
      const registration = Object.assign(new EventTarget(), {
        update: async () => undefined,
        waiting: {},
        active: {},
      });
      act(() => registered.at(-1)?.onRegisteredSW?.("/service-worker.js", registration));
      const onNeedReload = registered.at(-1)?.onNeedReload;
      // Ohne eigenes onNeedReload lüde vite-plugin-pwa sofort neu, ohne zu speichern.
      expect(onNeedReload).toBeTypeOf("function");
      onNeedReload?.();
      navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));
      await vi.waitFor(() => expect(reload).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve));
      expect(order).toEqual(["save", "reload"]);
    } finally {
      cleanup();
      unregister();
      Object.defineProperty(window, "location", { configurable: true, value: location });
    }
  });

  it("sucht mit dem registrierten Service Worker, bis die Seite geht", () => {
    const update = vi.fn(async () => undefined);
    const registration = Object.assign(new EventTarget(), { update });
    const { unmount } = render(<PwaStatus />);
    act(() => registered.at(-1)?.onRegisteredSW?.("/service-worker.js", registration));
    window.dispatchEvent(new Event("focus"));
    expect(update).toHaveBeenCalledTimes(1);
    unmount();
    vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000 });
    try {
      window.dispatchEvent(new Event("focus"));
      expect(update).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
