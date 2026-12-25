import type { CopyIndex } from "../offline-copy";
import type { OfflineStore, Step } from "../offline-store";

/** Wie IndexedDB, nur im Arbeitsspeicher; alle Fenster teilen ihn. */
export const memoryStore = () => {
  const state: { index: CopyIndex | null; values: Map<string, string> } = {
    index: null,
    values: new Map(),
  };
  const broken = { write: false, read: false };
  const apply = (step: Step) => {
    if (step === "keep") return;
    if (step === "clear") {
      state.index = null;
      state.values.clear();
      return;
    }
    if (broken.write) throw new Error("QuotaExceededError");
    if (step.drop === "all") state.values.clear();
    else for (const id of step.drop) state.values.delete(id);
    for (const [id, value] of step.put) state.values.set(id, value);
    state.index = step.index;
  };
  const store: OfflineStore = {
    read: async () => {
      if (broken.read) throw new Error("kaputt");
      return state.index && { index: state.index, values: new Map(state.values) };
    },
    update: async (decide) => apply(decide(state.index)),
  };
  return { store, state, broken };
};
