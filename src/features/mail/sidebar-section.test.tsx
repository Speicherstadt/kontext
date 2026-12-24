import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kontext.mail.sidebar.toggled";

/** Lädt den Baustein frisch, wie nach einem Neuladen der Seite: storedSet liest beim Laden. */
const load = async () => {
  vi.resetModules();
  return import("./sidebar-section");
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const MAIL = "application/x-kontext-mail";

/** jsdom kennt keinen DragEvent; `dataTransfer` und `relatedTarget` kommen deshalb von Hand dazu. */
const drag = (
  type: "dragEnter" | "dragLeave",
  element: Element,
  { kind = MAIL, from = null as Element | null } = {},
) => {
  const event = createEvent[type](element);
  Object.defineProperties(event, {
    dataTransfer: { value: { types: [kind] } },
    relatedTarget: { value: from },
  });
  fireEvent(element, event);
};

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("isOpen", () => {
  it("folgt dem Startzustand, bis der Abschnitt umgestellt ist", async () => {
    const { isOpen } = await load();
    expect(isOpen("own", true, new Set())).toBe(true);
    expect(isOpen("own", true, new Set(["own"]))).toBe(false);
    expect(isOpen("mailbox:b", false, new Set())).toBe(false);
    expect(isOpen("mailbox:b", false, new Set(["mailbox:b"]))).toBe(true);
  });
});

describe("SidebarSection", () => {
  const section = async (startsOpen: boolean, holdsOpenFolder = false) => {
    const { SidebarSection } = await load();
    return render(
      <SidebarSection
        id="mailboxes"
        label="Postfächer"
        startsOpen={startsOpen}
        holdsOpenFolder={holdsOpenFolder}
      >
        <a href="/mail/b/inbox">info@</a>
      </SidebarSection>,
    );
  };

  it("klappt mit der Kopfzeile zu und merkt sich das über ein Neuladen", async () => {
    await section(true);
    const heading = screen.getByRole("button", { name: "Postfächer" });
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "info@" })).toBeTruthy();

    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "info@" })).toBeNull();
    expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual(["mailboxes"]);

    cleanup();
    await section(true);
    expect(screen.getByRole("button", { name: "Postfächer" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("vergisst nichts, wenn ein Abschnitt wieder im Startzustand ist", async () => {
    await section(false);
    const heading = screen.getByRole("button", { name: "Postfächer" });
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(heading);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual([]);
  });

  it("markiert die Kopfzeile nur zugeklappt, wenn der offene Ordner darin liegt", async () => {
    await section(true, true);
    const heading = screen.getByRole("button", { name: "Postfächer" });
    expect(heading.getAttribute("aria-current")).toBeNull();
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-current")).toBe("true");
  });

  it("zeigt zugeklappt, was sonst im Abschnitt zu sehen wäre", async () => {
    const { SidebarSection } = await load();
    render(
      <SidebarSection
        id="own"
        label="Jonas Weber"
        startsOpen
        holdsOpenFolder={false}
        folded={<span>4 ungelesen</span>}
      >
        <a href="/mail/a/inbox">Posteingang</a>
      </SidebarSection>,
    );
    expect(screen.queryByText("4 ungelesen")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Jonas Weber" }));
    expect(screen.getByText("4 ungelesen")).toBeTruthy();
  });

  it("zeigt den Zähler eines Postfachs offen wie zugeklappt und nennt ihn im Namen", async () => {
    const { SidebarSection } = await load();
    render(
      <SidebarSection
        id="mailbox:b"
        label="info@weber-haustechnik.test"
        foldLabel="Ordner von info@weber-haustechnik.test"
        mailbox="other"
        startsOpen={false}
        holdsOpenFolder={false}
        count={<span>12</span>}
      >
        <a href="/mail/b/inbox">Posteingang</a>
      </SidebarSection>,
    );
    const heading = screen.getByRole("button", {
      name: "Ordner von info@weber-haustechnik.test 12",
    });
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    expect(heading.textContent).toBe("info@weber-haustechnik.test 12");
  });

  it("heißt mit eigenem Namen anders als die Überschrift und nennt zugeklappt die Ungelesenen", async () => {
    const { SidebarSection } = await load();
    render(
      <SidebarSection
        id="own"
        label="jonas@weber-haustechnik.test"
        foldLabel="Ordner von jonas@weber-haustechnik.test"
        startsOpen
        holdsOpenFolder={false}
        folded={<span>4</span>}
      >
        <a href="/mail/a/inbox">Posteingang</a>
      </SidebarSection>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Ordner von jonas@weber-haustechnik.test" }),
    );
    expect(
      screen.getByRole("button", { name: "Ordner von jonas@weber-haustechnik.test 4" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^jonas@/ })).toBeNull();
  });

  const folded = async () => {
    vi.useFakeTimers();
    await section(false);
    return screen.getByRole("button", { name: "Postfächer" });
  };
  const expanded = (heading: Element) => heading.getAttribute("aria-expanded");

  it("klappt auf, wenn eine gezogene Mail eine halbe Sekunde darauf ruht, und bleibt offen", async () => {
    const heading = await folded();
    drag("dragEnter", heading);
    wait(499);
    expect(expanded(heading)).toBe("false");
    wait(1);
    expect(expanded(heading)).toBe("true");
    drag("dragLeave", heading);
    expect(expanded(heading)).toBe("true");
    expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual(["mailboxes"]);
  });

  it("klappt so auch einen Abschnitt auf, der offen anfängt und zugeklappt wurde", async () => {
    vi.useFakeTimers();
    await section(true);
    const heading = screen.getByRole("button", { name: "Postfächer" });
    fireEvent.click(heading);
    drag("dragEnter", heading);
    wait(500);
    expect(expanded(heading)).toBe("true");
    expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual([]);
  });

  it("bleibt zu, wenn die Mail die Überschrift vorher verlässt", async () => {
    const heading = await folded();
    drag("dragEnter", heading);
    wait(300);
    drag("dragLeave", heading);
    wait(1000);
    expect(expanded(heading)).toBe("false");
  });

  it("zählt den Wechsel innerhalb der Überschrift nicht als Verlassen", async () => {
    const heading = await folded();
    const [icon, text] = heading.querySelectorAll(":scope > span");
    drag("dragEnter", icon as Element);
    wait(300);
    drag("dragEnter", text as Element, { from: icon as Element });
    drag("dragLeave", icon as Element, { from: text as Element });
    wait(200);
    expect(expanded(heading)).toBe("true");
  });

  it("öffnet nichts für ein Postfach, das beim Umsortieren darüber gezogen wird", async () => {
    const heading = await folded();
    drag("dragEnter", heading, { kind: "application/x-kontext-order" });
    wait(1000);
    expect(expanded(heading)).toBe("false");
  });
});
