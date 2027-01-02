/** Mit dem echten Router: Er muss den Übergang hier beginnen und dabei die Ansicht wechseln. */
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { slideScreens } from "./screen-motion";

type Options = { update: () => Promise<void>; types: string[] };

const skip = vi.fn();
/** Lässt jede begonnene Bewegung zu Ende sein. */
const endings: (() => void)[] = [];
const finishAll = () => act(async () => endings.splice(0).forEach((end) => void end()));
/** Jeder Übergang: was vorher dastand, was danach, und wie es gleitet. */
const slides: string[] = [];
const shown = () => document.querySelector("p")?.textContent;

const browserStarts = ({ update, types }: Options) => {
  const before = shown();
  const done = update().then(() => {
    slides.push(`${before} → ${shown()}: ${types.join(", ")}`);
  });
  return {
    // Wie im Browser, wenn das Fenster verdeckt ist: Gewechselt wird trotzdem.
    ready: Promise.reject(new DOMException("skipped", "AbortError")),
    updateCallbackDone: done,
    finished: new Promise<void>((end) => endings.push(end)),
    skipTransition: skip,
  };
};

const media = (matches: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ media: query, matches }));

const start = async () => {
  const root = createRootRoute();
  const mail = createRoute({
    getParentRoute: () => root,
    path: "/mail/$accountId/$mailboxId",
    validateSearch: (search) => search as { email?: string; folders?: boolean },
    component: function Mail() {
      const { email, folders } = mail.useSearch();
      return createElement("p", null, folders ? "Ordner" : email ? "Mail" : "Liste");
    },
  });
  const calendar = createRoute({
    getParentRoute: () => root,
    path: "/calendar",
    component: () => createElement("p", null, "Kalender"),
  });
  const router = createRouter({
    history: createBrowserHistory(),
    routeTree: root.addChildren([mail, calendar]),
  });
  slideScreens(router);
  render(createElement(RouterProvider, { router: router as never }));
  await screen.findByText("Liste");
  const go = (href: string, state = {}) =>
    act(() => router.navigate({ href, state } as never) as Promise<void>);
  /** `swiped`: Der Browser hat den Wisch schon gezeigt. */
  const back = (swiped: boolean) =>
    act(async () => {
      Object.defineProperty(PopStateEvent.prototype, "hasUAVisualTransition", {
        configurable: true,
        get: () => swiped,
      });
      router.history.back();
      await new Promise((done) => setTimeout(done, 50));
    });
  return { go, back };
};

beforeEach(() => {
  slides.length = 0;
  skip.mockClear();
  window.history.replaceState(null, "", "/mail/a/inbox");
  media(true);
  vi.stubGlobal("CSS", { supports: () => true });
  Object.assign(document, { startViewTransition: browserStarts });
});
afterEach(async () => {
  await finishAll();
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
});

it("gleitet beim Laden nicht, dann hinein und zurück", async () => {
  const { go, back } = await start();
  expect(slides).toEqual([]);
  await go("/mail/a/inbox?email=1");
  await back(false);
  expect(slides).toEqual(["Liste → Mail: forward", "Mail → Liste: back"]);
});

it("schiebt Mailliste und Ordner nebeneinander", async () => {
  const { go } = await start();
  await go("/mail/a/inbox?folders=true");
  await go("/mail/a/inbox");
  expect(slides).toEqual(["Liste → Ordner: back, beside", "Ordner → Liste: forward, beside"]);
});

it("gleitet nicht noch einmal, wenn der Browser den Wisch zurück schon zeigt", async () => {
  const { go, back } = await start();
  await go("/mail/a/inbox?email=1");
  await back(true);
  expect(shown()).toBe("Liste");
  await go("/mail/a/inbox?email=2");
  expect(slides).toEqual(["Liste → Mail: forward", "Liste → Mail: forward"]);
});

it("gleitet nicht, wenn die Leiste eine App an ihrer letzten Stelle wieder öffnet", async () => {
  const { go } = await start();
  await go("/calendar");
  await go("/mail/a/inbox?email=1", { restored: true });
  expect(shown()).toBe("Mail");
  expect(slides).toEqual([]);
});

it("endet, sobald jemand weitertippt", async () => {
  const { go } = await start();
  window.dispatchEvent(new Event("pointerdown"));
  expect(skip).not.toHaveBeenCalled();
  await go("/mail/a/inbox?email=1");
  window.dispatchEvent(new Event("pointerdown"));
  expect(skip).toHaveBeenCalledOnce();
  await finishAll();
  window.dispatchEvent(new Event("pointerdown"));
  expect(skip).toHaveBeenCalledOnce();
});

it.each([
  ["ab `md` und mit „Bewegung reduzieren“", () => media(false)],
  [
    "in einem Browser ohne Übergänge",
    () => Reflect.deleteProperty(document, "startViewTransition"),
  ],
  ["in einem Browser ohne ihre Typen", () => vi.stubGlobal("CSS", { supports: () => false })],
])("wechselt sofort: %s", async (_, set) => {
  const { go } = await start();
  set();
  await go("/mail/a/inbox?email=1");
  expect(shown()).toBe("Mail");
  expect(slides).toEqual([]);
});
