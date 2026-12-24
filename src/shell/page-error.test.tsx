import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageError } from "./page-error";

/** Eine Liste neben der Leiste; die Mail „broken“ lässt sich nicht zeichnen. */
const open = async (path: string) => {
  const root = createRootRoute({
    component: () => (
      <>
        <nav aria-label="Apps">Leiste</nav>
        <Outlet />
      </>
    ),
  });
  const list = createRoute({
    getParentRoute: () => root,
    path: "/mail/$box",
    validateSearch: ({ email }): { email?: string } => (email ? { email: String(email) } : {}),
    component: () => {
      const { email } = list.useSearch();
      if (email === "broken") throw new Error("Inhalt aus der Mail");
      return <p>{email ? `Mail ${email}` : "Liste"}</p>;
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([list]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultErrorComponent: PageError,
  });
  render(<RouterProvider router={router as never} />);
  const go = (href: string) => act(() => router.navigate({ href }));
  return { router, go };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PageError", () => {
  it("steht statt der Seite neben der Leiste, der Fehler nur in der Konsole", async () => {
    await open("/mail/inbox?email=broken");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Diese Ansicht lässt sich nicht anzeigen");
    expect(screen.getByRole("navigation", { name: "Apps" })).not.toBeNull();
    expect(screen.getByRole("button", { name: "Neu laden" })).not.toBeNull();
    expect(document.body.textContent).not.toContain("Inhalt aus der Mail");
    expect(vi.mocked(console.error).mock.calls.flat().map(String).join()).toContain(
      "Inhalt aus der Mail",
    );
  });

  it("führt zurück zur Liste, ohne die Auswahl in der Adresse", async () => {
    const { router } = await open("/mail/inbox?email=broken");
    await act(async () =>
      fireEvent.click(await screen.findByRole("link", { name: "Zur Übersicht" })),
    );
    await screen.findByText("Liste");
    expect(router.state.location.href).toBe("/mail/inbox");
  });

  it("geht weg, sobald eine andere Mail aufgeht", async () => {
    const { go } = await open("/mail/inbox?email=broken");
    await screen.findByRole("alert");
    await go("/mail/inbox?email=b");
    await screen.findByText("Mail b");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
