/**
 * Die Eingabetaste im Formular: Strg+Enter (Cmd+Enter am Mac) sendet, Enter allein geht nur weiter
 * ins nächste Feld. Ohne das würde der Browser das Formular bei Enter in jedem Feld absenden.
 */
import type { KeyboardEvent } from "react";

const FIELDS = 'input:not([type="file"]), [contenteditable="true"]';

/** Wie in Gmail und Outlook; nur, wenn „Senden“ es könnte. */
const send = (form: HTMLFormElement) => {
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (submit && !submit.disabled) submit.click();
};

const focusNext = (form: HTMLFormElement, field: HTMLInputElement) => {
  const fields = [...form.querySelectorAll<HTMLElement>(FIELDS)];
  fields[fields.indexOf(field) + 1]?.focus();
};

export const onComposerKey = (event: KeyboardEvent<HTMLFormElement>) => {
  const { target, currentTarget: form } = event;
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  // Nicht aus einem Dialog in einem Portal („Später senden“): React reicht dessen Tasten auch her.
  if (!(target instanceof HTMLElement) || !form.contains(target)) return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    send(form);
    return;
  }
  // Schon verbraucht: Das Empfängerfeld hat aus dem Getippten eine Adresse gemacht.
  if (event.defaultPrevented || !(target instanceof HTMLInputElement)) return;
  event.preventDefault();
  focusNext(form, target);
};
