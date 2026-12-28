import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MenuContent, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { ToastProvider } from "@/components/ui/toast";
import type { People } from "@/lib/presence";
import { readingOffline } from "@/lib/reading-offline";
import { PersonAvatar } from "./person-avatar";
import { StatusItems } from "./status-items";

vi.mock("@/directory/queries", () => ({ useMe: () => "jonas", usePeople: () => [] }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));

const PEOPLE: People = {
  online: ["anna"],
  onMobile: ["sandra"],
  onCall: ["petra"],
  statuses: [{ memberId: "max", mode: "away", until: null }],
};

const server = { people: PEOPLE, put: vi.fn(), refuses: false };

beforeEach(() => {
  server.people = PEOPLE;
  server.refuses = false;
  server.put.mockClear();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json(server.people);
    server.put(JSON.parse(String(init.body)));
    return server.refuses
      ? Response.json({ error: "Ungültig" }, { status: 400 })
      : new Response(null, { status: 204 });
  });
});
afterEach(() => {
  cleanup();
  act(() => readingOffline.set(false));
  vi.unstubAllGlobals();
});

const show = (children: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>,
  );

const labels = () => screen.queryAllByRole("img").map((sign) => sign.getAttribute("aria-label"));

describe("PersonAvatar", () => {
  const everyone = ["anna", "sandra", "petra", "max", "ole", "jonas"].map((id) => (
    <PersonAvatar key={id} id={id} name={id} size={24} />
  ));

  it("says of everyone how they can be reached, also that they are offline", async () => {
    show(everyone);
    await waitFor(() =>
      expect(labels()).toEqual([
        "Online",
        "Offline, wird am Handy benachrichtigt",
        "Telefoniert",
        "Abwesend",
        "Offline",
        // Whoever looks is there, even if the server has not heard of this page yet.
        "Online",
      ]),
    );
  });

  it("claims nothing about anyone without a network", async () => {
    show(everyone);
    await waitFor(() => expect(labels()).toHaveLength(6));
    act(() => readingOffline.set(true));
    expect(labels()).toEqual([]);
  });
});

describe("StatusItems", () => {
  const openMenu = async () => {
    show(
      <MenuRoot defaultOpen>
        <MenuTrigger>Menü</MenuTrigger>
        <MenuContent>
          <StatusItems />
        </MenuContent>
      </MenuRoot>,
    );
    await screen.findByText("Status: Online");
  };
  const pickOpenEnded = async (status: string) => {
    fireEvent.keyDown(screen.getByRole("menuitem", { name: status }), { key: "ArrowRight" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Bis ich es ändere" }));
  };

  it("sets a status for as long as chosen", async () => {
    await openMenu();
    await pickOpenEnded("Bitte nicht stören");
    await waitFor(() => expect(server.put).toHaveBeenCalledWith({ mode: "dnd", until: null }));
  });

  it("says so when the server refuses", async () => {
    server.refuses = true;
    await openMenu();
    await pickOpenEnded("Abwesend");
    expect(await screen.findByText(/Ungültig/)).toBeTruthy();
  });
});
