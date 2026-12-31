/** Mit dem echten Router: Die Richtung muss im selben Bild ankommen wie die neue Ansicht. */
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ScreenMotion } from "./screen-motion";

/** Was in jedem Bild zu sehen war: die Ansicht und die Richtung am Rahmen darum. */
const seen: string[] = [];
const note = (frame: HTMLElement | null) => {
  const slide = frame?.closest<HTMLElement>("[data-slide]")?.dataset.slide ?? "still";
  if (frame) seen.push(`${frame.textContent} ${slide}`);
};

const start = async () => {
  const root = createRootRoute({
    component: () => (
      <ScreenMotion>
        <Outlet />
      </ScreenMotion>
    ),
  });
  const mail = createRoute({
    getParentRoute: () => root,
    path: "/mail/$accountId/$mailboxId",
    validateSearch: (search) => search as { email?: string },
    // Bei jedem Zeichnen notiert, noch vor dem Bild.
    component: function Mail() {
      const { email } = mail.useSearch();
      return <p ref={(frame) => note(frame)}>{email ? "Mail" : "Liste"}</p>;
    },
  });
  const calendar = createRoute({
    getParentRoute: () => root,
    path: "/calendar",
    component: () => <p ref={(frame) => note(frame)}>Kalender</p>,
  });
  const router = createRouter({
    history: createBrowserHistory(),
    routeTree: root.addChildren([mail, calendar]),
  });
  render(<RouterProvider router={router as never} />);
  await act(() => router.load());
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
  seen.length = 0;
  window.history.replaceState(null, "", "/mail/a/inbox");
});
afterEach(cleanup);

it("gleitet beim Laden nicht, dann mit der neuen Ansicht hinein und zurück", async () => {
  const { go, back } = await start();
  await screen.findByText("Liste");
  expect(new Set(seen)).toEqual(new Set(["Liste still"]));
  seen.length = 0;
  await go("/mail/a/inbox?email=1");
  // Nie „Liste forward“: Die alte Ansicht finge sonst selbst an zu gleiten.
  expect(new Set(seen)).toEqual(new Set(["Mail forward"]));
  seen.length = 0;
  await back(false);
  expect(new Set(seen)).toEqual(new Set(["Liste back"]));
});

it("gleitet nicht noch einmal, wenn der Browser den Wisch zurück schon zeigt", async () => {
  const { go, back } = await start();
  await go("/mail/a/inbox?email=1");
  await back(true);
  expect(seen.at(-1)).toBe("Liste still");
  await go("/mail/a/inbox?email=2");
  expect(seen.at(-1)).toBe("Mail forward");
});

it("gleitet nicht, wenn die Leiste eine App an ihrer letzten Stelle wieder öffnet", async () => {
  const { go } = await start();
  await go("/calendar");
  await go("/mail/a/inbox?email=1", { restored: true });
  expect(seen.at(-1)).toBe("Mail still");
});
