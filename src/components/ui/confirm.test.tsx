import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { m } from "@/paraglide/messages";
import { type ConfirmOptions, ConfirmProvider, splitQuestion, useConfirm } from "./confirm";
import { Dialog } from "./dialog";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "./menu";

afterEach(cleanup);

const question: ConfirmOptions = {
  title: "Kontakt löschen?",
  text: "Das lässt sich nicht rückgängig machen.",
  action: "Löschen",
  destructive: true,
};

/** A button that asks and writes down the answer. */
const Asker = ({ answers }: { answers: boolean[] }) => {
  const confirm = useConfirm();
  return (
    <button type="button" onClick={async () => answers.push(await confirm(question))}>
      Fragen
    </button>
  );
};

/** The same from an item of a "…" menu, which is gone once chosen. */
const MenuAsker = ({ answers }: { answers: boolean[] }) => {
  const confirm = useConfirm();
  return (
    <MenuRoot>
      <MenuTrigger>Menü</MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={async () => answers.push(await confirm(question))}>Löschen …</MenuItem>
      </MenuContent>
    </MenuRoot>
  );
};

/** Asks without a provider around it. */
const Lonely = ({ failures }: { failures: unknown[] }) => {
  const confirm = useConfirm();
  return (
    <button type="button" onClick={() => confirm(question).catch((error) => failures.push(error))}>
      Fragen
    </button>
  );
};

/** Like books-dialog.tsx: a dialog that is open and asks from inside. */
const InDialog = ({ answers }: { answers: boolean[] }) => {
  const confirm = useConfirm();
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Adressbücher">
      <button type="button" onClick={async () => answers.push(await confirm(question))}>
        Adressbuch löschen: Test
      </button>
    </Dialog>
  );
};

const ask = () => {
  const answers: boolean[] = [];
  render(
    <ConfirmProvider>
      <Asker answers={answers} />
    </ConfirmProvider>,
  );
  const opener = screen.getByRole("button", { name: "Fragen" });
  opener.focus();
  fireEvent.click(opener);
  return { answers, opener };
};

describe("useConfirm", () => {
  it("shows title, text, the action and „Abbrechen“ in a dialog of the app", async () => {
    ask();
    const dialog = await screen.findByRole("alertdialog", { name: "Kontakt löschen?" });
    expect(dialog.textContent).toContain("Das lässt sich nicht rückgängig machen.");
    expect(screen.getByRole("button", { name: "Löschen" }).className).toContain("text-danger");
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeTruthy();
  });

  it("is an alertdialog, so screen readers announce it as a warning", async () => {
    ask();
    expect(await screen.findByRole("alertdialog", { name: "Kontakt löschen?" })).toBeTruthy();
  });

  it("puts the focus on „Abbrechen“, so Enter does not run the action by mistake", async () => {
    ask();
    await screen.findByRole("alertdialog");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abbrechen" }));
  });

  it("puts the focus on „Abbrechen“ also when it asks from inside another dialog", async () => {
    render(
      <ConfirmProvider>
        <InDialog answers={[]} />
      </ConfirmProvider>,
    );
    const opener = await screen.findByRole("button", { name: "Adressbuch löschen: Test" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("alertdialog", { name: "Kontakt löschen?" });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abbrechen" })),
    );
  });

  it("answers yes with the action and gives the focus back", async () => {
    const { answers, opener } = ask();
    fireEvent.click(await screen.findByRole("button", { name: "Löschen" }));
    await waitFor(() => expect(answers).toEqual([true]));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("answers no with „Abbrechen“", async () => {
    const { answers } = ask();
    fireEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(answers).toEqual([false]));
  });

  it("answers no with Escape and gives the focus back", async () => {
    const { answers, opener } = ask();
    fireEvent.keyDown(await screen.findByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(answers).toEqual([false]));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("keeps the question when it came from a menu item that is gone, and focuses the menu's button", async () => {
    const answers: boolean[] = [];
    render(
      <ConfirmProvider>
        <MenuAsker answers={answers} />
      </ConfirmProvider>,
    );
    const trigger = screen.getByRole("button", { name: "Menü" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    const item = await screen.findByRole("menuitem", { name: "Löschen …" });
    item.focus();
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Löschen" }));
    await waitFor(() => expect(answers).toEqual([true]));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("answers an open question no when the next one comes", async () => {
    const { answers, opener } = ask();
    await screen.findByRole("alertdialog");
    fireEvent.click(opener);
    await waitFor(() => expect(answers).toEqual([false]));
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
  });

  it("fails loudly without the provider instead of answering for the person", async () => {
    const failures: unknown[] = [];
    render(<Lonely failures={failures} />);
    fireEvent.click(screen.getByRole("button", { name: "Fragen" }));
    await waitFor(() => expect(String(failures[0])).toContain("ConfirmProvider"));
  });
});

describe("splitQuestion", () => {
  it("puts the question in the title and what follows in the text", () => {
    expect(
      splitQuestion("Diese Nachricht löschen? Fotos und Dateien darin werden mitgelöscht."),
    ).toEqual({
      title: "Diese Nachricht löschen?",
      text: "Fotos und Dateien darin werden mitgelöscht.",
    });
  });

  it("keeps a question without a second sentence whole", () => {
    expect(splitQuestion("2 Kontakte löschen?")).toEqual({ title: "2 Kontakte löschen?" });
  });

  it("does not split inside a name someone gave", () => {
    expect(splitQuestion(m.snippets_delete_confirm({ title: "Rückruf? Gern" }))).toEqual({
      title: "Textbaustein „Rückruf? Gern“ löschen?",
    });
    expect(splitQuestion(m.chat_leave_confirm({ name: "Was? Nun" }))).toEqual({
      title: "Kanal „Was? Nun“ verlassen?",
      text: "Sie sehen den Verlauf dann nicht mehr.",
    });
  });
});
