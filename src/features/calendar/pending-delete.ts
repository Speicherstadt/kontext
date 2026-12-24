/**
 * Ein gelöschter Termin wartet, solange die Meldung mit „Rückgängig“ steht: Bis dahin ist er nur
 * ausgeblendet, erst dann wird gelöscht und abgesagt (#539). Der Speicher gehört der App, nicht dem
 * Fenster oder Menü, das beim Löschen verschwindet.
 */
import { useMemo } from "react";
import type { CalendarEvent } from "@/lib/jscalendar";
import { createStore } from "@/lib/store";

type Deletion = {
  hides: (event: CalendarEvent) => boolean;
  /** Löscht sofort; ein zweiter Aufruf wartet nur auf den ersten. */
  commit: () => Promise<void>;
  /** Hält den Timer an, ohne zu löschen. */
  stop: () => void;
};

const pendingStore = createStore<readonly Deletion[]>([]);
/** Schon begonnene; die nächste wartet auf sie, damit sie deren Änderung an der Serie sieht. */
const committing = new Map<Deletion, Promise<void>>();

/**
 * Wer den Tab in der Wartezeit schließt oder neu lädt, verlöre das Löschen: Der Browser fragt nach.
 * Beim Entladen zu löschen geht nicht, es sind mehrere Anfragen samt Absagen; wer trotzdem geht,
 * behält den Termin, und niemand bekommt eine Absage.
 */
const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

const update = (pending: readonly Deletion[]) => {
  if (pending.length) window.addEventListener("beforeunload", askBeforeLeaving);
  else window.removeEventListener("beforeunload", askBeforeLeaving);
  pendingStore.set(pending);
};

const forget = (deletion: Deletion) => {
  committing.delete(deletion);
  update(pendingStore.get().filter((one) => one !== deletion));
};

/** Ruft `run` nach den schon begonnenen auf; je Löschung nur einmal. */
const commitInOrder = (deletion: Deletion, run: () => Promise<unknown>): Promise<void> => {
  const started = committing.get(deletion);
  if (started) return started;
  const next = Promise.allSettled([...committing.values()])
    .then(async () => {
      await run();
    })
    .finally(() => forget(deletion));
  committing.set(deletion, next);
  return next;
};

/**
 * Blendet aus, was `hides` trifft, und ruft `run` nach `delay` auf. `run` meldet seine Fehler
 * selbst; danach ist wieder zu sehen, was der Server noch hat. `cancel` wirkt nur bis dahin.
 */
export const scheduleDeletion = ({
  hides,
  run,
  delay,
  onStart,
}: {
  hides: Deletion["hides"];
  run: () => Promise<unknown>;
  delay: number;
  onStart: (cancel: () => void) => void;
}) => {
  const cancel = () => {
    if (committing.has(deletion)) return;
    clearTimeout(timer);
    forget(deletion);
  };
  const deletion: Deletion = {
    hides,
    stop: () => clearTimeout(timer),
    commit: () => {
      clearTimeout(timer);
      onStart(cancel);
      return commitInOrder(deletion, run);
    },
  };
  const timer = setTimeout(() => void deletion.commit(), delay);
  update([...pendingStore.get(), deletion]);
  return cancel;
};

/** Löscht alles Wartende sofort, z. B. vor dem Abmelden. */
export const flushDeletions = async (): Promise<void> => {
  await Promise.all(pendingStore.get().map((deletion) => deletion.commit()));
};

/**
 * Gibt alles Wartende auf, wenn die Anmeldung schon zu Ende ist: Löschen ginge nicht mehr, und die
 * Nachfrage beim Verlassen hielte das Neuladen auf.
 */
export const dropDeletions = (): void => {
  for (const deletion of pendingStore.get()) deletion.stop();
  update([]);
};

/** `events` ohne die, deren Löschen wartet. */
export const useShownEvents = <T extends CalendarEvent>(events: T[]): T[] => {
  const pending = pendingStore.use();
  return useMemo(
    () => events.filter((event) => !pending.some((deletion) => deletion.hides(event))),
    [events, pending],
  );
};
