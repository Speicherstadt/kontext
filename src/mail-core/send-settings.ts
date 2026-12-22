/**
 * How long a sent mail waits for "Rückgängig", per device (like the colour scheme); storage may
 * be missing, then the default.
 */
import { useSyncExternalStore } from "react";
import { DEFAULT_UNDO, UNDO_CHOICES, type UndoSeconds } from "@/lib/schedule";
import { createListeners } from "@/lib/store";

const KEY = "kontext.mail.undo";
const { subscribe, notify } = createListeners();

const read = (): UndoSeconds => {
  try {
    const stored = window.localStorage.getItem(KEY);
    const value = Number(stored);
    return stored !== null && (UNDO_CHOICES as readonly number[]).includes(value)
      ? (value as UndoSeconds)
      : DEFAULT_UNDO;
  } catch {
    return DEFAULT_UNDO;
  }
};

export const setUndoSeconds = (seconds: UndoSeconds) => {
  try {
    window.localStorage.setItem(KEY, String(seconds));
  } catch {
    // not kept; the default next time
  }
  notify();
};

export const useUndoSeconds = (): UndoSeconds =>
  useSyncExternalStore(subscribe, read, () => DEFAULT_UNDO);
