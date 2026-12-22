import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditorToolbar } from "@/mail-core/editor-toolbar";
import { richText } from "@/mail-core/rich-text";
import { m } from "@/paraglide/messages";

let editor: Editor | undefined;
afterEach(() => {
  cleanup();
  editor?.destroy();
});

const pressed = (label: string) =>
  screen.getByRole("button", { name: label }).getAttribute("aria-pressed");

describe("EditorToolbar", () => {
  it("shows each button of every group pressed by its own state", () => {
    // Fetter Text in einer nummerierten Liste: von den Knöpfen mit Zustand sind nur diese zwei an.
    editor = new Editor({
      extensions: richText(),
      content: "<ol><li><p><strong>fett</strong></p></li></ol>",
    });
    editor.commands.setTextSelection(3);
    render(
      <TooltipProvider>
        <EditorToolbar editor={editor} />
      </TooltipProvider>,
    );
    expect(pressed(m.fmt_bold())).toBe("true");
    expect(pressed(m.fmt_italic())).toBe("false");
    expect(pressed(m.fmt_strike())).toBe("false");
    expect(pressed(m.fmt_bullets())).toBe("false");
    expect(pressed(m.fmt_numbers())).toBe("true");
    expect(pressed(m.fmt_link())).toBe("false");
    expect(pressed(m.fmt_quote())).toBe("false");
    // Knöpfe ohne Zustand sind keine Umschalter.
    expect(pressed(m.fmt_indent())).toBeNull();
  });

  it("ist ein Tab-Stopp, und die Pfeiltasten gehen von Knopf zu Knopf", async () => {
    const shown = new Editor({ extensions: richText() });
    editor = shown;
    const bar = (extra?: string) => (
      <TooltipProvider>
        <EditorToolbar
          editor={shown}
          extra={extra ? <button type="button">{extra}</button> : null}
        />
      </TooltipProvider>
    );
    const { rerender } = render(bar());
    const stops = () =>
      screen
        .getAllByRole("button")
        .filter((button) => button.tabIndex === 0)
        .map((button) => button.getAttribute("aria-label"));
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    const focused = () => document.activeElement?.getAttribute("aria-label");
    expect(stops()).toEqual([m.fmt_bold()]);
    screen.getByRole("button", { name: m.fmt_bold() }).focus();
    press("ArrowRight");
    expect(focused()).toBe(m.fmt_italic());
    expect(stops()).toEqual([m.fmt_italic()]);
    press("Home");
    press("ArrowLeft");
    expect(focused()).toBe(m.fmt_table());
    // Ein Knopf, der später dazukommt, ist kein weiterer Stopp.
    rerender(bar("Neu"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Neu" }).tabIndex).toBe(-1));
    expect(stops()).toEqual([m.fmt_table()]);
  });

  it("Escape in einem Menü gibt den Fokus an dessen Knopf zurück", async () => {
    editor = new Editor({ extensions: richText() });
    render(
      <TooltipProvider>
        <EditorToolbar editor={editor} />
      </TooltipProvider>,
    );
    const button = screen.getByRole("button", { name: m.fmt_size() });
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });
});
