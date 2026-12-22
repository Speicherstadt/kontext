import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { teamsInvitationHtml, teamsJoinLink } from "../../../dev/seed-teams";
import { CollapsedNotes } from "./collapsed-notes";
import { EventNotes } from "./event-notes";

vi.mock("@/components/theme/use-theme", () => ({ useTheme: () => ({ theme: "light" }) }));

afterEach(cleanup);

describe("EventNotes", () => {
  it("makes the addresses in plain notes clickable, in a new tab", () => {
    render(
      <EventNotes
        event={{ description: `Beitreten: ${teamsJoinLink}\nKennung: Xa7Lq2` }}
        className="text-muted"
      />,
    );
    const link = screen.getByRole("link", { name: teamsJoinLink });
    expect(link.getAttribute("href")).toBe(teamsJoinLink);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.parentElement?.textContent).toBe(`Beitreten: ${teamsJoinLink}\nKennung: Xa7Lq2`);
  });

  it("shows a link written as Text<URL> under its text, in the guarded frame", () => {
    const { container } = render(
      <EventNotes
        event={{
          description: `Jetzt an der Besprechung teilnehmen<${teamsJoinLink}>\nKennung: Xa7Lq2`,
        }}
      />,
    );
    // The frame of notes in HTML, with its link guard (link-guard.tsx).
    const frame = screen.getByTitle("Notizen") as HTMLIFrameElement;
    const shown = new DOMParser().parseFromString(frame.getAttribute("srcdoc") ?? "", "text/html");
    const link = shown.querySelector("a");
    expect(link?.textContent).toBe("Jetzt an der Besprechung teilnehmen");
    expect(link?.getAttribute("href")).toBe(teamsJoinLink);
    expect(shown.body.textContent).not.toContain(teamsJoinLink);
    expect(shown.body.textContent).toContain("Kennung: Xa7Lq2");
    expect(container.textContent).not.toContain("teams.microsoft.com");
  });

  it("shows notes in HTML in a sandboxed frame of their own, without their tags as text", () => {
    const { container } = render(
      <EventNotes
        event={{ description: teamsInvitationHtml, descriptionContentType: "text/html" }}
      />,
    );
    expect(container.textContent).not.toContain("<div");
    const frame = screen.getByTitle("Notizen") as HTMLIFrameElement;
    // No allow-scripts: nothing in the notes runs; links open outside the sandbox.
    expect(frame.getAttribute("sandbox")).toBe(
      "allow-same-origin allow-popups allow-popups-to-escape-sandbox",
    );
    expect(frame.getAttribute("srcdoc")).toContain(`href="${teamsJoinLink}"`);
  });

  it("shows nothing without notes", () => {
    const { container } = render(<EventNotes event={{}} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("EventNotes als Text: Links wie in einer Mail", () => {
  const SUSPICIOUS = "https://bank.example@evil.example/";
  const notes = (description: string) => <EventNotes event={{ description }} />;
  const fire = (link: HTMLElement, type: "click" | "contextMenu" | "dragStart", init = {}) => {
    const event = createEvent[type](link, init);
    fireEvent(link, event);
    return event;
  };

  it("fragt vor einem auffälligen Link nach und zeigt sein Ziel", async () => {
    render(notes(`Raum: ${SUSPICIOUS}`));
    const link = screen.getByRole("link");
    expect(link.getAttribute("aria-description")).toBe("Der Link führt zu evil.example");
    expect(fire(link, "click").defaultPrevented).toBe(true);
    const dialog = await screen.findByRole("dialog", { name: "Link öffnen?" });
    expect(dialog.textContent).toContain("evil.example");
  });

  it("öffnet einen gewöhnlichen Link ohne Rückfrage", () => {
    render(notes("Raum: https://portal.example/raum"));
    const link = screen.getByRole("link");
    expect(link.hasAttribute("aria-description")).toBe(false);
    expect(fire(link, "click").defaultPrevented).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("zeigt das Ziel unter dem Zeiger, bis er den Link verlässt", () => {
    render(notes("Raum: https://portal.example/raum"));
    const link = screen.getByRole("link");
    fireEvent.pointerOver(link);
    expect(screen.getByText("portal.example")).toBeTruthy();
    // Der Zeiger geht aus den Notizen auf die Seite.
    fireEvent.pointerOut(link, { relatedTarget: document.body });
    expect(screen.queryByText("portal.example")).toBeNull();
  });

  it("öffnet per Rechtsklick das Menü für den Link", async () => {
    render(notes(`Raum: ${SUSPICIOUS}`));
    const click = fire(screen.getByRole("link"), "contextMenu", {
      button: 2,
      clientX: 20,
      clientY: 10,
    });
    expect(click.defaultPrevented).toBe(true);
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("prüft die Links neuer Notizen an derselben Stelle neu", () => {
    const { rerender } = render(notes(`Raum: ${SUSPICIOUS}`));
    rerender(notes("Raum: https://portal.example/raum"));
    const link = screen.getByRole("link");
    expect(link.hasAttribute("aria-description")).toBe(false);
    expect(fire(link, "click").defaultPrevented).toBe(false);
    rerender(notes(`Raum: ${SUSPICIOUS}`));
    expect(fire(screen.getByRole("link"), "click").defaultPrevented).toBe(true);
  });
});

describe("EventNotes in CollapsedNotes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("klappt Notizen ein, die ein neuer Text lang macht", () => {
    // jsdom misst nichts: Die Höhe ist gegeben, und beobachtet wird, was noch in der Seite steht.
    const observed = new Map<Element, () => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly measure: () => void) {}
        observe(element: Element) {
          observed.set(element, this.measure);
        }
        disconnect() {}
      },
    );
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(100);
    const notes = (description: string) => (
      <CollapsedNotes>
        <EventNotes event={{ description }} />
      </CollapsedNotes>
    );
    const { rerender } = render(notes("Kurz"));
    expect(screen.queryByRole("button")).toBeNull();
    rerender(notes("Zeile\n".repeat(60)));
    height.mockReturnValue(900);
    act(() => {
      for (const [element, measure] of observed) if (element.isConnected) measure();
    });
    expect(screen.getByRole("button", { name: "Mehr anzeigen" })).toBeTruthy();
  });
});
