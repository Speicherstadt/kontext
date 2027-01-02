import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Globe } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { ExplainedMark, Mark, MarkSymbol } from "./mark";

afterEach(cleanup);

const HINT = "Bisher keine Mails mit dieser Adresse";
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Mark", () => {
  it("steht im Namen eines Links mit Text und Erklärung, ohne title und ohne Knopf darin", () => {
    render(
      <a href="/mail">
        <Mark hint={HINT}>Erster Kontakt</Mark>
        <MarkSymbol icon={Globe} hint="Extern · Von außerhalb der Firma" />
      </a>,
    );
    const link = screen.getByRole("link");
    expect(link.textContent).toContain(`Erster Kontakt · ${HINT}`);
    expect(link.textContent).toContain("Extern · Von außerhalb der Firma");
    expect(link.querySelector("[title], button")).toBeNull();
  });
});

describe("ExplainedMark", () => {
  it("zeigt die Erklärung beim Antippen und schließt sie mit Esc", async () => {
    render(<ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>);
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    fireEvent.pointerDown(mark, { pointerType: "touch", button: 0 });
    fireEvent.click(mark);
    await settled();
    expect(screen.getByRole("dialog", { name: "Erster Kontakt" }).textContent).toBe(HINT);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("zeigt die Erklärung nach Esc nicht gleich wieder als Hinweis, beim nächsten Fokus schon", async () => {
    render(<ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>);
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    act(() => mark.focus());
    fireEvent.click(mark);
    await settled();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settled();
    expect(document.activeElement).toBe(mark);
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => mark.blur());
    act(() => mark.focus());
    expect(screen.getByRole("tooltip")).toBeTruthy();
  });

  it("zeigt den Hinweis wieder, nachdem ein Klick daneben die Erklärung geschlossen hat", async () => {
    render(
      <>
        <ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>
        <p>daneben</p>
      </>,
    );
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    const beside = screen.getByText("daneben");
    fireEvent.click(mark);
    await settled();
    // Die Maus verlässt die Marke, solange die Erklärung offen ist, und klickt daneben.
    fireEvent.pointerLeave(mark, { pointerType: "mouse" });
    fireEvent.pointerDown(beside, { pointerType: "mouse", button: 0 });
    fireEvent.click(beside);
    await settled();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.pointerMove(mark, { pointerType: "mouse" });
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeNull());
  });

  it("zeigt den Hinweis wieder, wenn die Maus die Marke schon vor Esc verlassen hat", async () => {
    render(<ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>);
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    fireEvent.click(mark);
    await settled();
    fireEvent.pointerLeave(mark, { pointerType: "mouse" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settled();
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerEnter(mark, { pointerType: "mouse" });
    fireEvent.pointerMove(mark, { pointerType: "mouse" });
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeNull());
  });

  it("wird mit offenem Hinweis nicht doppelt beschrieben", () => {
    render(<ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>);
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    act(() => mark.focus());
    const spoken = mark
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .filter(Boolean);
    expect(spoken).toEqual([HINT]);
  });

  it("beschreibt sich einem Screenreader auch ungeöffnet", () => {
    render(<ExplainedMark hint={HINT}>Erster Kontakt</ExplainedMark>);
    const mark = screen.getByRole("button", { name: "Erster Kontakt" });
    const described = document.getElementById(mark.getAttribute("aria-describedby")!);
    expect(described?.textContent).toBe(HINT);
  });
});
