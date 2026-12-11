import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@/lib/chat";
import { MessageText } from "./message-text";

const anna = { id: "anna", name: "Anna Weber" };

const message = (text: string, format?: "markdown" | null): Message => ({
  id: "m1",
  channelId: "c1",
  parentId: null,
  alsoInChannel: false,
  authorId: "max",
  text,
  format,
  mentions: ["anna"],
  files: [],
  cards: [],
  createdAt: "2026-10-24T08:00:00Z",
  editedAt: null,
  deleted: false,
  call: null,
  reactions: [],
  replies: null,
});

const show = (text: string, format?: "markdown" | null) =>
  render(<MessageText message={message(text, format)} people={[anna]} me="jonas" />).container;

afterEach(cleanup);

describe("MessageText of a message without a format mark", () => {
  const text =
    "- eins\n* zwei **fett** _kursiv_ [Plan](https://example.test/p)\n@Anna siehe https://example.test/x.";

  it("shows the characters as typed, as before the formatter", () => {
    const view = show(text);
    expect(view.querySelector("strong, em, ul, li, br")).toBeNull();
    expect(view.textContent).toBe(text);
    expect(view.querySelectorAll("p")).toHaveLength(1);
  });

  it("still links a bare address and marks the mention", () => {
    const view = show(text);
    const links = [...view.querySelectorAll("a")];
    // The old reading links every address, also inside "[Plan](…)", and never "[Plan]" itself.
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://example.test/p",
      "https://example.test/x",
    ]);
    expect(view.textContent).toContain("@Anna");
  });

  it("treats a null mark like none", () => {
    expect(show("**fett**", null).querySelector("strong")).toBeNull();
  });
});

describe("MessageText of a message marked markdown", () => {
  it("shows bold, italic and a list as elements, without their marks", () => {
    const view = show("**wichtig** und _dringend_\n- eins\n- zwei", "markdown");
    expect(view.querySelector("strong")?.textContent).toBe("wichtig");
    expect(view.querySelector("em")?.textContent).toBe("dringend");
    expect([...view.querySelectorAll("ul > li")].map((item) => item.textContent)).toEqual([
      "eins",
      "zwei",
    ]);
    expect(view.textContent).not.toContain("*");
    expect(view.textContent).not.toContain("_");
  });

  it("keeps line breaks and empty lines", () => {
    const view = show("eins\n\nzwei", "markdown");
    expect(view.querySelectorAll("br")).toHaveLength(2);
  });

  it("opens a link safely and shows its real address on hover", () => {
    const view = show("[Rechnung](https://example.test/r)", "markdown");
    const link = view.querySelector("a");
    expect(link?.textContent).toBe("Rechnung");
    expect(link?.getAttribute("href")).toBe("https://example.test/r");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noreferrer noopener");
    expect(link?.getAttribute("title")).toBe("https://example.test/r");
  });

  it("makes no link of a javascript: or data: address", () => {
    const view = show("[x](javascript:alert(1)) [y](data:text/html,hi)", "markdown");
    expect(view.querySelector("a")).toBeNull();
    expect(view.textContent).toBe("[x](javascript:alert(1)) [y](data:text/html,hi)");
  });

  it("lets bold enclose a mention and a link", () => {
    const view = show("**Wichtig @Anna bitte https://example.test/x**", "markdown");
    const bold = view.querySelector("strong");
    expect(bold?.textContent).toBe("Wichtig @Anna bitte https://example.test/x");
    expect(bold?.querySelector("a")?.getAttribute("href")).toBe("https://example.test/x");
    expect(bold?.textContent).toContain("@Anna");
  });

  it("marks the edit", () => {
    const edited = { ...message("**neu**", "markdown"), editedAt: "2026-10-24T09:00:00Z" };
    const { container } = render(<MessageText message={edited} people={[anna]} me="jonas" />);
    expect(container.textContent).toContain("(bearbeitet)");
  });

  it("gibt gleichen Zeilen, Absätzen und Teilen je einen eigenen Schlüssel", () => {
    // React meldet doppelte Schlüssel über console.error und kann dann Teile doppelt oder gar
    // nicht zeigen.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const text = "**a** b **a** b\n**a** b\n\n- a\n- a\n\n**a** b **a** b\n**a** b";
    const view = show(text, "markdown");
    const keyWarnings = errors.mock.calls.filter((call) => String(call[0]).includes("same key"));
    errors.mockRestore();
    expect(keyWarnings).toEqual([]);
    expect(view.querySelectorAll("p")).toHaveLength(2);
    expect(view.querySelectorAll("li")).toHaveLength(2);
    expect(view.querySelectorAll("strong")).toHaveLength(6);
    expect(view.textContent).toBe("a b a ba baaa b a ba b");
  });
});
