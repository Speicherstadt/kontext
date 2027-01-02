import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MenuContent, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { ToastProvider } from "@/components/ui/toast";
import type { People, Presence } from "@/lib/presence";
import { readingOffline } from "@/lib/reading-offline";

import { EmployeeAvatar, EmployeePresence, PersonAvatar, PresenceText } from "./person-avatar";
import { PresenceBadge } from "./presence-badge";
import { StatusDialog } from "./status-dialog";

import { StatusItems } from "./status-items";

vi.mock("@/directory/queries", () => ({
  useMe: () => "jonas",
  usePeople: () => [
    { id: "max", email: "max@weber-haustechnik.test" },
    { id: "sandra", email: "sandra@weber.test" },
  ],
}));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));

const PEOPLE: People = {
  online: ["anna"],
  onMobile: ["sandra"],
  onCall: ["petra"],
  statuses: [{ memberId: "max", mode: "away", until: null }],
};

const server = { people: PEOPLE, put: vi.fn(), refuses: false, before: Promise.resolve() };

beforeEach(() => {
  server.people = PEOPLE;
  server.refuses = false;
  server.before = Promise.resolve();
  server.put.mockClear();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json(server.people);
    server.put(JSON.parse(String(init.body)));
    await server.before;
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

const names = () => screen.queryAllByRole("button").map((button) => button.textContent);

describe("PersonAvatar", () => {
  const everyone = ["anna", "sandra", "petra", "max", "ole", "jonas"].map((id) => (
    <button key={id} type="button">
      <PersonAvatar id={id} name={id} size={24} />
      {id}
      <PresenceText id={id} />
    </button>
  ));

  it("says of everyone after their name how they can be reached, also that they are offline", async () => {
    show(everyone);
    await waitFor(() =>
      expect(names()).toEqual([
        "anna, Online",
        "sandra, Offline, wird am Handy benachrichtigt",
        "petra, Telefoniert",
        "max, Abwesend",
        "ole, Offline",
        // Whoever looks is there, even if the server has not heard of this page yet.
        "jonas, Online",
      ]),
    );
  });

  it("claims nothing about anyone without a network", async () => {
    show(everyone);
    await screen.findByText(/Abwesend/);
    act(() => readingOffline.set(true));
    expect(names()).toEqual(["anna", "sandra", "petra", "max", "ole", "jonas"]);
    expect(screen.queryAllByTitle(/./)).toEqual([]);
  });
});

describe("PresenceBadge", () => {
  const ALL: Presence[] = [
    { kind: "online" },
    { kind: "offline" },
    { kind: "call" },
    { kind: "mobile" },
    { kind: "dnd", until: null },
    { kind: "away", until: null },
  ];

  it.each([24, 36])("draws its signs whole on a picture of %i px", (avatar) => {
    const { container } = show(
      ALL.map((presence) => (
        <PresenceBadge key={presence.kind} presence={presence} avatar={avatar} />
      )),
    );
    const drawings = [...container.querySelectorAll("svg")];
    expect(drawings).toHaveLength(4);
    for (const svg of drawings) {
      const [x = 1, y = 1, width = 0, height = 0] = (svg.getAttribute("viewBox") ?? "")
        .split(" ")
        .map(Number);
      // Lucide draws on 24 × 24: all of it has to lie in the window.
      expect([x <= 0, y <= 0, x + width >= 24, y + height >= 24]).toEqual([true, true, true, true]);
    }
  });

  it("stays at the picture where a row stretches it", async () => {
    show(<PersonAvatar id="anna" name="Anna" size={28} />);
    const around = (await screen.findByTitle("Online")).parentElement;
    expect([around?.style.width, around?.style.height]).toEqual(["28px", "28px"]);
  });
});

describe("EmployeePresence", () => {
  it("says it in words, which the silent sign does not", async () => {
    show(<EmployeePresence email="max@weber-haustechnik.test" />);
    expect(await screen.findByText(/Abwesend/)).toBeTruthy();
  });
});

describe("StatusDialog", () => {
  const onOpenChange = vi.fn();
  const open = async (status: People["statuses"][number]) => {
    onOpenChange.mockClear();
    server.people = { ...PEOPLE, statuses: [status] };
    show(<StatusDialog open onOpenChange={onOpenChange} opener={{ current: null }} />);
    await screen.findByRole("group", { name: "Bis" });
  };
  const inDays = (days: number) => {
    const date = new Date(Date.now() + days * 86_400_000);
    return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  };

  it("shows that a status has no end and closes once one is chosen", async () => {
    await open({ memberId: "jonas", mode: "dnd", until: null });
    const openEnded = screen.getByRole("button", { name: "Bis ich es ändere" });
    expect(openEnded.getAttribute("aria-pressed")).toBe("true");
    const hour = screen.getByRole("button", { name: "1 Stunde" });
    expect(hour.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(hour);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(server.put).toHaveBeenCalledTimes(1));
  });

  it("empties the end once the status has none any more", async () => {
    const until = new Date(Date.now() + 86_400_000).toISOString();
    await open({ memberId: "jonas", mode: "away", until });
    const day = screen.getByLabelText<HTMLInputElement>("Datum");
    const time = screen.getByLabelText<HTMLInputElement>("Uhrzeit");
    expect([day.value, time.value]).not.toContain("");
    fireEvent.click(screen.getByRole("button", { name: "Bis ich es ändere" }));
    await waitFor(() => expect([day.value, time.value]).toEqual(["", ""]));
  });

  it("does not take an end that is over, and says so", async () => {
    await open({
      memberId: "jonas",
      mode: "dnd",
      until: new Date(Date.now() + 86_400_000).toISOString(),
    });
    fireEvent.change(screen.getByLabelText("Datum"), { target: { value: inDays(-2) } });
    fireEvent.blur(screen.getByLabelText("Datum"));
    expect(await screen.findByText("Diese Zeit ist schon vorbei.")).toBeTruthy();
    expect(server.put).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Datum"), { target: { value: inDays(3) } });
    await waitFor(() => expect(server.put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Diese Zeit ist schon vorbei.")).toBeNull();
  });
});

describe("EmployeeAvatar", () => {
  it("finds the person by their address", async () => {
    show(<EmployeeAvatar email="sandra@weber.test" name="Sandra Weber" size={36} />);
    expect(await screen.findByTitle("Offline, wird am Handy benachrichtigt")).toBeTruthy();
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
  const pick = async (status: string, duration: string) => {
    fireEvent.keyDown(screen.getByRole("menuitem", { name: status }), { key: "ArrowRight" });
    fireEvent.click(await screen.findByRole("menuitem", { name: duration }));
  };
  const pickOpenEnded = (status: string) => pick(status, "Bis ich es ändere");

  it("sends the end of the chosen time", async () => {
    await openMenu();
    const before = Date.now();
    await pick("Abwesend", "1 Stunde");
    await waitFor(() => expect(server.put).toHaveBeenCalled());
    const { mode, until } = server.put.mock.calls[0]![0] as { mode: string; until: string };
    expect(mode).toBe("away");
    expect(Math.abs(Date.parse(until) - before - 3_600_000)).toBeLessThan(5_000);
  });

  it("shows the chosen status before the server answers, and the old one if it refuses", async () => {
    server.refuses = true;
    show(
      <>
        <PersonAvatar id="jonas" name="Jonas" size={24} />
        <p data-testid="own">
          <PresenceText id="jonas" />
        </p>
        <MenuRoot defaultOpen modal={false}>
          <MenuTrigger>Menü</MenuTrigger>
          <MenuContent>
            <StatusItems />
          </MenuContent>
        </MenuRoot>
      </>,
    );
    await screen.findByText("Status: Online");
    const own = () => screen.getByTestId("own").textContent;
    const answer = Promise.withResolvers<void>();
    server.before = answer.promise;
    await pickOpenEnded("Abwesend");
    await waitFor(() => expect(own()).toBe(", Abwesend"));
    answer.resolve();
    await waitFor(() => expect(own()).toBe(", Online"));
  });

  it("sets a status for as long as chosen", async () => {
    await openMenu();
    await pickOpenEnded("Bitte nicht stören");
    await waitFor(() => expect(server.put).toHaveBeenCalledWith({ mode: "dnd", until: null }));
  });

  it.each(["Abwesend", "Bitte nicht stören"])(
    "marks the status that is chosen: %s",
    async (name) => {
      await openMenu();
      const marked = () =>
        screen.getAllByRole("menuitem").filter((item) => item.querySelector(".lucide-check"));
      expect(marked().map((item) => item.textContent?.trim())).toEqual(["Erreichbar"]);
      await pickOpenEnded(name);
      await waitFor(() => expect(server.put).toHaveBeenCalled());
      fireEvent.keyDown(screen.getByRole("button", { name: "Menü", hidden: true }), {
        key: "Enter",
      });
      await screen.findByText(`Status: ${name}`);
      expect(marked().map((item) => item.textContent?.trim())).toEqual([name]);
    },
  );

  it("says so when the server refuses", async () => {
    server.refuses = true;
    await openMenu();
    await pickOpenEnded("Abwesend");
    expect(await screen.findByText(/Ungültig/)).toBeTruthy();
  });
});
