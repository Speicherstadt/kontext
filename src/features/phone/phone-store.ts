/**
 * The phone call this app is in, and the ringing calls hidden here: one for the whole app, so a
 * call goes on while one switches to the contact or the mail.
 */
import { createStore } from "@/lib/store";

export type ActivePhone = {
  callId: string;
  token: string;
  url: string;
};

type State = { active: ActivePhone | null; dismissed: string[] };

// Ein Telefonat für die ganze App.
const store = createStore<State>({ active: null, dismissed: [] });
const set = (next: Partial<State>) => store.set({ ...store.get(), ...next });

export const enterPhone = (active: ActivePhone) => set({ active });
export const leavePhone = () => set({ active: null });
export const dismissPhone = (callId: string) =>
  set({ dismissed: [...new Set([...store.get().dismissed, callId])] });

export const usePhoneStore = store.use;
