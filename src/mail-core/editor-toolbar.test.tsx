import { cleanup, render, screen } from "@testing-library/react";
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
});
