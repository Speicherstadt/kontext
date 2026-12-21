import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { teamsInvitationHtml, teamsJoinLink } from "../../../dev/seed-teams";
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
