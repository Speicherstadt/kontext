/**
 * A question before an action, as a dialog of the app and never the browser's `window.confirm`:
 * that one fits neither the look, nor the buttons' words ("OK"), nor the dark mode, and some
 * surroundings suppress it. `await confirm({ … })` answers true for the action, false for
 * "Abbrechen", Escape or a click beside it.
 *
 * The question lives with the provider at the app's root, not with what asked: a menu item is gone
 * once chosen, and its handler goes on after the answer.
 */
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";
import { holdFocus, ignoreHeldKey, standInsFor } from "@/lib/focus";
import { m } from "@/paraglide/messages";
import { Button } from "./button";
import { Dialog, DialogActions } from "./dialog";

export type ConfirmOptions = {
  /** The question, e.g. "Delete contact?"; a sentence after it goes below as the text. */
  title: string;
  /** What follows from it, if the title does not say it. */
  text?: string;
  /** The button's word for the action, e.g. "Delete". */
  action: string;
  /** Deleting or removing: the button is `danger`. */
  destructive?: boolean;
  /** Aborted once what asks is gone (left with "Back"): the question goes with it, answered no. */
  signal?: AbortSignal;
};

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

type Question = ConfirmOptions & {
  answer: (yes: boolean) => void;
  returnTo: HTMLElement | null;
  /** Was den Fokus nimmt, wenn `returnTo` mit dem Gelöschten verschwindet. */
  standIns: HTMLElement[];
  /** A new question is a new dialog, with the focus on its "Abbrechen" again. */
  id: number;
};

const missing: Confirm = () => Promise.reject(new Error("useConfirm outside ConfirmProvider"));

const ConfirmContext = createContext<Confirm>(missing);

export const useConfirm = (): Confirm => useContext(ConfirmContext);

/**
 * The question of a text such as „Diese Nachricht löschen? Fotos … werden mitgelöscht.“ as the
 * title, the rest as the text: the texts of the app say both in one, and a whole paragraph as the
 * title would be too heavy.
 */
export const splitQuestion = (question: string): { title: string; text?: string } => {
  // The last "? " with no question after it: a "? " in a name (a snippet "Rückruf? Gern") stays.
  const end = question.lastIndexOf("? ");
  return end < 0 || question.slice(end + 2).includes("?")
    ? { title: question }
    : { title: question.slice(0, end + 1), text: question.slice(end + 2).trim() };
};

/**
 * Where the focus goes back to: what had it when the question came, or, for an item of a "…"
 * menu that goes away with the menu, the menu's button (Radix names the menu after it). A sheet that
 * closes with the choice names its button itself (`data-opener`, message-actions.tsx).
 */
export const returnTarget = (): HTMLElement | null => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const menu = active.closest<HTMLElement>('[role="menu"], [data-opener]');
  const opener = menu?.dataset.opener ?? menu?.getAttribute("aria-labelledby");
  const trigger = opener ? document.getElementById(opener) : null;
  return trigger ?? active;
};

export const ConfirmProvider = ({ children }: { children: ReactNode }) => {
  const [question, setQuestion] = useState<Question | null>(null);
  const open = useRef<Question | null>(null);
  const asked = useRef(0);
  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise((resolve) => {
        // One question at a time: a new one answers the open one with no.
        open.current?.answer(false);
        asked.current += 1;
        const returnTo = returnTarget();
        const next: Question = {
          ...options,
          returnTo,
          standIns: returnTo ? standInsFor(returnTo) : [],
          id: asked.current,
          answer: (yes) => {
            resolve(yes);
            if (open.current !== next) return;
            open.current = null;
            setQuestion(null);
          },
        };
        open.current = next;
        setQuestion(next);
        options.signal?.addEventListener("abort", () => next.answer(false), { once: true });
      }),
    [],
  );
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {question ? <ConfirmDialog key={question.id} question={question} /> : null}
    </ConfirmContext.Provider>
  );
};

const ConfirmDialog = ({ question }: { question: Question }) => {
  const { action, destructive, answer, returnTo, standIns } = question;
  const { title, text } = question.text ? question : splitQuestion(question.title);
  const cancel = useRef<HTMLButtonElement>(null);
  // Through Radix, not `autoFocus`: asked from inside another dialog, that one's focus trap would
  // still pull the focus back before this dialog's own trap takes over.
  const focusCancel = (event: Event) => {
    event.preventDefault();
    cancel.current?.focus();
  };
  const giveFocusBack = (event: Event) => {
    ignoreHeldKey();
    if (returnTo && holdFocus(returnTo, standIns)) event.preventDefault();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) answer(false);
      }}
      title={title}
      description={text}
      role="alertdialog"
      onOpenAutoFocus={focusCancel}
      onCloseAutoFocus={giveFocusBack}
    >
      <DialogActions>
        {/* Focused first: Enter right after the question does not run the action by mistake. */}
        <Button variant="ghost" ref={cancel} onClick={() => answer(false)}>
          {m.common_cancel()}
        </Button>
        <Button variant={destructive ? "danger" : "primary"} onClick={() => answer(true)}>
          {action}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
