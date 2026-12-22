import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { setAskEmpty } from "@/mail-core/send-settings";
import { m } from "@/paraglide/messages";
import { useEmptyQuestion } from "./empty-question";

const Form = ({ answers, text }: { answers: boolean[]; text: string }) => {
  const subject = useRef<HTMLInputElement>(null);
  const ask = useEmptyQuestion(subject, null);
  const mail = { subject: "", html: text, signature: "", attached: false };
  return (
    <>
      <input aria-label="Betreff" ref={subject} />
      <button type="button" onClick={async () => answers.push(await ask(mail))}>
        Senden
      </button>
    </>
  );
};

const setup = (text = "<p>Hallo</p>") => {
  const answers: boolean[] = [];
  render(
    <ConfirmProvider>
      <Form answers={answers} text={text} />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Senden" }));
  return answers;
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

  it("fragt nur einmal, wenn Betreff und Text fehlen, und sendet auf Wunsch", async () => {
    const answers = setup("<p></p>");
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
