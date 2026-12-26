/** Mit dem echten Router: was beim Verlassen einer wieder aufgegangenen Stelle und im Verlauf geschieht. */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  redirect,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMarkRead } from "@/features/mail/mail-parts";
import type { Mailbox } from "@/jmap/types";
import { useAppTarget, useRememberPlaces } from "./app-places";

const stub = vi.hoisted(() => ({
  email: null as unknown,
  actions: { setSeen: vi.fn(async () => undefined), setCategory: vi.fn(async () => undefined) },
}));
vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "a" }));
vi.mock("@/mail-core/actions", () => ({ useEmailActions: () => stub.actions }));

const mailbox = { id: "f1", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox;
const Shell = () => {
  useRememberPlaces();
  const targetOf = useAppTarget();
  return (
    <>
      {["/start", "/mail", "/calendar"].map((app) => (
        <Link key={app} {...targetOf(app)}>
          {`App ${app}`}
        </Link>
      ))}
      <Outlet />
    </>
  );
};
const Mail = () => {
  useMarkRead("a", mailbox, stub.email as never, { loading: false });
  return <p>Mailseite</p>;
};

const start = async (path: string) => {
  const root = createRootRoute({ component: Shell });
  const page = (at: string) =>
    createRoute({ getParentRoute: () => root, path: at, component: () => <p>{`Seite ${at}`}</p> });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: root.addChildren([
      page("/start"),
      page("/calendar"),
      createRoute({
        getParentRoute: () => root,
        path: "/mail/$accountId/$mailboxId",
        component: Mail,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/mail",
        beforeLoad: async () => {
          await Promise.resolve();
          throw redirect({ to: "/mail/a/inbox" as never });
        },
      }),
    ]),
  });
  render(<RouterProvider router={router as never} />);
  await act(() => router.load());
  const go = async (app: string, text: string) => {
    fireEvent.click(screen.getByText(`App ${app}`));
    await screen.findByText(text);
    await act(async () => void (await new Promise((done) => setTimeout(done, 30))));
  };
  return { router, go };
};

afterEach(() => {
  cleanup();
  stub.actions.setSeen.mockClear();
});

it("lässt die ungelesen markierte Mail auch beim erneuten Verlassen ungelesen", async () => {
  stub.email = { id: "m1", keywords: { $seen: true } };
  const { go } = await start("/mail/a/f1?email=m1");
  await go("/start", "Seite /start");
  stub.email = { id: "m1", keywords: {} };
  await go("/mail", "Mailseite");
  expect(stub.actions.setSeen).not.toHaveBeenCalled();
  await go("/start", "Seite /start");
  expect(stub.actions.setSeen).not.toHaveBeenCalled();
});

it("legt im Posteingang mit noch einem Klick auf „Mail“ keinen zweiten Eintrag an", async () => {
  stub.email = null;
  const { router, go } = await start("/mail/a/f1");
  // Der erste Klick führt aus dem Ordner in die Standardansicht.
  await go("/mail", "Mailseite");
  expect(router.state.location.pathname).toBe("/mail/a/inbox");
  const before = router.history.length;
  await go("/mail", "Mailseite");
  expect(router.state.location.pathname).toBe("/mail/a/inbox");
  expect(router.history.length).toBe(before);
});
