import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollapsedNotes, isLongNotes } from "./collapsed-notes";

/** jsdom lays nothing out: the notes' height is given. */
const withHeight = (height: number) =>
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(height);

// jsdom has no ResizeObserver; the height is measured once on mount here.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CollapsedNotes", () => {
  it("folds only notes that are clearly longer than the folded height", () => {
    expect(isLongNotes(120)).toBe(false);
    expect(isLongNotes(240)).toBe(false);
    expect(isLongNotes(600)).toBe(true);
  });

  it("leaves short notes as they are, without a button", () => {
    withHeight(100);
    render(
      <CollapsedNotes>
        <p>Kurz</p>
      </CollapsedNotes>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Kurz").parentElement?.style.maxHeight).toBe("");
  });

  it("folds long notes and shows them whole with one tap, and folds them again", () => {
    withHeight(900);
    render(
      <CollapsedNotes>
        <p>Lang</p>
      </CollapsedNotes>,
    );
    const notes = screen.getByText("Lang").parentElement!;
    const more = screen.getByRole("button", { name: "Mehr anzeigen" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(more.getAttribute("aria-controls")).toBe(notes.id);
    expect(notes.style.maxHeight).toBe("160px");

    fireEvent.click(more);
    const less = screen.getByRole("button", { name: "Weniger anzeigen" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    expect(notes.style.maxHeight).toBe("");

    fireEvent.click(less);
    expect(notes.style.maxHeight).toBe("160px");
  });

  it("unfolds when the focus moves into the frame of notes in HTML (no focusin there)", () => {
    withHeight(900);
    render(
      <CollapsedNotes>
        <iframe title="Notizen" />
      </CollapsedNotes>,
    );
    screen.getByTitle("Notizen").focus();
    fireEvent.blur(window);
    expect(screen.getByRole("button", { name: "Weniger anzeigen" })).toBeTruthy();
  });

  it("hides no fixed child (the links' status line) under a mask", () => {
    withHeight(900);
    render(
      <CollapsedNotes>
        <p>Lang</p>
      </CollapsedNotes>,
    );
    for (
      let element: HTMLElement | null = screen.getByText("Lang");
      element;
      element = element.parentElement
    )
      expect(element.style.maskImage ?? "").toBe("");
  });

  it("unfolds when the focus moves into the notes, so a focused link is not hidden", () => {
    withHeight(900);
    render(
      <CollapsedNotes>
        <a href="https://bau.test/">Plan</a>
      </CollapsedNotes>,
    );
    fireEvent.focusIn(screen.getByRole("link", { name: "Plan" }));
    expect(screen.getByRole("button", { name: "Weniger anzeigen" })).toBeTruthy();
  });
});
