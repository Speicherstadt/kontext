/** Mit dem echten Router: Die Seite, die man gerade verlässt, ändert die Adresse der nächsten nicht. */
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useSearch,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useLeaveMissing } from "./restored-place";

const CONTACT = ["id", "account"];
const Contacts = () => {
  useLeaveMissing(true, CONTACT);
  return <p>Kontakte</p>;
};
const BOOK = ["book"];
const ContactInBook = () => {
  const { book, id } = useSearch({ strict: false }) as { book?: string; id?: string };
  useLeaveMissing(Boolean(book), BOOK);
  useLeaveMissing(!book && Boolean(id), CONTACT);
  return <p>Kontakte</p>;
};

afterEach(cleanup);

it("lässt der wieder aufgegangenen Mail ihr Postfach, wenn man von einem gelöschten Kontakt kommt", async () => {
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/contacts?id=weg"] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/contacts", component: Contacts }),
      createRoute({
        getParentRoute: () => root,
        path: "/mail/$accountId/$mailboxId",
        component: () => <p>Mail</p>,
      }),
    ]),
  });
  render(<RouterProvider router={router as never} />);
  await act(() => router.load());
  expect(screen.getByText("Kontakte")).toBeTruthy();
  await act(async () => {
    await router.navigate({
      to: "/mail/all/inbox",
      search: { email: "m1", account: "info" },
      state: { restored: true },
    } as never);
    await new Promise((done) => setTimeout(done, 30));
  });
  expect(screen.getByText("Mail")).toBeTruthy();
  expect(router.state.location.search).toEqual({ email: "m1", account: "info" });
});

it("führt über das gelöschte Adressbuch weiter bis zur Liste, wenn auch der Kontakt fehlt", async () => {
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/start"] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/start", component: () => <p>Start</p> }),
      createRoute({ getParentRoute: () => root, path: "/contacts", component: ContactInBook }),
    ]),
  });
  render(<RouterProvider router={router as never} />);
  await act(() => router.load());
  await act(async () => {
    await router.navigate({
      to: "/contacts",
      search: { book: "a:weg", id: "weg", account: "a" },
      state: { restored: true },
    } as never);
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(router.state.location.search).toEqual({});
});

const OneContact = () => {
  const { id } = useSearch({ strict: false }) as { id?: string };
  useLeaveMissing(Boolean(id) && id !== "da", CONTACT);
  return <p>{id ?? "Liste"}</p>;
};

it("öffnet mit „Zurück“ von einem gelöschten Kontakt wieder den davor", async () => {
  const root = createRootRoute({ component: Outlet });
  const history = createMemoryHistory({ initialEntries: ["/start"] });
  const router = createRouter({
    history,
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/start", component: () => <p>Start</p> }),
      createRoute({ getParentRoute: () => root, path: "/contacts", component: OneContact }),
    ]),
  });
  const settle = () => new Promise((done) => setTimeout(done, 50));
  render(<RouterProvider router={router as never} />);
  await act(() => router.load());
  const go = (search: object, state: object) =>
    act(async () => {
      await router.navigate({ to: "/contacts", search, state } as never);
      await settle();
    });
  await go({ id: "da" }, { restored: true });
  await go({ id: "weg" }, {});
  expect(router.state.location.search).toEqual({ id: "weg" });
  await act(async () => {
    history.back();
    await settle();
  });
  expect(router.state.location.search).toEqual({ id: "da" });
});
