import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import { ConfirmProvider } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { setAskEmpty } from "@/mail-core/send-settings";
import { m } from "@/paraglide/messages";
import { useEmptyQuestion } from "./empty-question";
import { SendLater } from "./send-later";

type FormProps = { answers: boolean[]; text: string; title?: string };

const Form = ({ answers, text, title = "" }: FormProps) => {
  const subject = useRef<HTMLInputElement>(null);
  const [dom, setDom] = useState<HTMLElement | null>(null);
  const ask = useEmptyQuestion(subject, dom ? ({ view: { dom } } as unknown as Editor) : null);
  const [next, setNext] = useState(false);
  const send = async () => {
    const yes = await ask(mail);
    answers.push(yes);
    setNext(yes);
  };
  const mail = { subject: title, html: text, signature: "", attached: false };
  return (
    <>
      <input aria-label="Betreff" ref={subject} />
      <textarea aria-label="Text" ref={setDom} />
      <button type="button" onClick={() => void send()}>
        Senden
      </button>
      <SendLater disabled={false} onPick={() => void send()} />
      <Dialog open={next} onOpenChange={setNext} title="Extern senden?">
        {/* Wie external-question.tsx: autoFocus auf „Zurück“. */}
        <Button autoFocus onClick={() => setNext(false)}>
          Zurück
        </Button>
      </Dialog>
    </>
  );
};

const show = (props: Partial<FormProps> = {}) => {
  const answers: boolean[] = [];
  render(
    <TooltipProvider>
      <ConfirmProvider>
        <Form answers={answers} text="<p>Hallo</p>" {...props} />
      </ConfirmProvider>
    </TooltipProvider>,
  );
  return answers;
};

const setup = (props?: Partial<FormProps>) => {
  const answers = show(props);
  fireEvent.click(screen.getByRole("button", { name: "Senden" }));
  return answers;
};

const cancelLeadsTo = async (field: string) => {
  fireEvent.click(await screen.findByRole("button", { name: m.common_cancel() }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(field)));
};

const openLater = async () => {
  const button = screen.getByRole("button", { name: m.mail_later() });
  button.focus();
  fireEvent.keyDown(button, { key: "Enter" });
  await screen.findByRole("menu");
};

afterEach(() => {
  cleanup();
  act(() => setAskEmpty(true));
});

describe("useEmptyQuestion", () => {
  it("„Abbrechen“ ist vorausgewählt und führt in den leeren Betreff", async () => {
    const answers = setup();
    await screen.findByRole("alertdialog", { name: m.mail_empty_subject() });
    const cancel = screen.getByRole("button", { name: m.common_cancel() });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.click(cancel);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Betreff")));
    expect(answers).toEqual([false]);
  });

  it("„Abbrechen“ führt in den leeren Text, wenn nur er fehlt", async () => {
    setup({ title: "Angebot", text: "<p></p>" });
    await screen.findByRole("alertdialog", { name: m.mail_empty_text() });
    await cancelLeadsTo("Text");
  });

  it("fragt auch bei „Später senden“ aus dem Menü und führt ins leere Feld", async () => {
    const answers = show();
    await openLater();
    fireEvent.click(screen.getAllByRole("menuitem")[0]!);
    await screen.findByRole("alertdialog", { name: m.mail_empty_subject() });
    await cancelLeadsTo("Betreff");
    expect(answers).toEqual([false]);
  });

  it("fragt auch bei „Später senden“ mit eigener Zeit und führt ins leere Feld", async () => {
    const answers = show();
    await openLater();
    fireEvent.click(screen.getByRole("menuitem", { name: m.mail_later_pick() }));
    fireEvent.click(await screen.findByRole("button", { name: m.mail_later_schedule() }));
    await screen.findByRole("alertdialog", { name: m.mail_empty_subject() });
    await cancelLeadsTo("Betreff");
    expect(answers).toEqual([false]);
  });

  it("die nächste Frage behält den Fokus und gibt ihn ans leere Feld zurück", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: m.mail_empty_send_anyway() }));
    const next = await screen.findByRole("dialog", { name: "Extern senden?" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    // Radix gibt den Fokus erst in einem eigenen Takt zurück.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(next.contains(document.activeElement)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Betreff")));
  });

  it("fragt nur einmal, wenn Betreff und Text fehlen, und sendet auf Wunsch", async () => {
    const answers = setup({ text: "<p></p>" });
    await screen.findByRole("alertdialog", { name: m.mail_empty_both() });
    fireEvent.click(screen.getByRole("button", { name: m.mail_empty_send_anyway() }));
    await waitFor(() => expect(answers).toEqual([true]));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("fragt nicht, wenn es in den Einstellungen aus ist", async () => {
    setAskEmpty(false);
    const answers = setup();
    await waitFor(() => expect(answers).toEqual([true]));
  });
});
