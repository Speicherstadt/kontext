import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { APP_IDENTITY_KEY } from "@/app-identity/queries";
import { AuthProvider, createAppClient } from "@/auth/auth";
import { KONTEXT } from "@/lib/app-identity";
import { m } from "@/paraglide/messages";
import { Route } from "./login";

const root = createRootRoute();
const login = Route.update({ id: "/login", path: "/login", getParentRoute: () => root } as never);

const openLogin = () => {
  const router = createRouter({
    routeTree: root.addChildren([login]),
    history: createMemoryHistory({ initialEntries: ["/login"] }),
    context: { client: null },
  } as never);
  const queryClient = new QueryClient();
  queryClient.setQueryData(APP_IDENTITY_KEY, KONTEXT);
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        initialClient={null}
        makeClient={() => createAppClient(() => {})}
        onChange={() => {}}
      >
        <RouterProvider router={router as never} />
      </AuthProvider>
    </QueryClientProvider>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("holt ein offenes Abmelden nach, bevor die Seite zum Firmenkonto geht", async () => {
  localStorage.setItem("kontext.sign-out-open", "s1");
  const steps: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    steps.push(url);
    return Response.json(url.endsWith("/check") ? { sso: true } : { success: true });
  });
  vi.stubGlobal("scrollTo", () => undefined);
  openLogin();
  const address = await screen.findByLabelText(m.login_email());
  vi.stubGlobal("location", { search: "", assign: (url: string) => steps.push(url) });
  fireEvent.change(address, { target: { value: "anna@firma.test" } });
  fireEvent.blur(address);
  fireEvent.click(await screen.findByRole("button", { name: m.login_sso_submit() }));
  await vi.waitFor(() => expect(steps).toHaveLength(3));
  expect(steps).toEqual([
    "/api/auth/sign-in/sso/check",
    "/api/auth/sign-out",
    "/api/auth/sign-in/sso?email=anna%40firma.test",
  ]);
});
