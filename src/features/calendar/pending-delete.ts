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
 * Blendet aus, was `hides` trifft, bis `commit` (die Meldung ist weg) `run` aufruft oder `cancel` es
 * zurücknimmt; danach tun beide nichts mehr. `run` meldet seine Fehler selbst; danach ist wieder zu
 * sehen, was der Server noch hat. `onStart`: Ab jetzt ist es nicht mehr zurückzunehmen.
 */
export const scheduleDeletion = ({
  hides,
  run,
  onStart,
}: {
  hides: Deletion["hides"];
  run: () => Promise<unknown>;
  onStart: () => void;
}) => {
  const deletion: Deletion = {
    hides,
    commit: async () => {
      if (!pendingStore.get().includes(deletion)) return;
      onStart();
      await commitInOrder(deletion, run);
    },
  };
  update([...pendingStore.get(), deletion]);
  return {
    commit: deletion.commit,
    cancel: () => {
      if (!committing.has(deletion)) forget(deletion);
    },
  };
};

/** Löscht alles Wartende sofort, z. B. vor dem Abmelden. */
export const flushDeletions = async (): Promise<void> => {
  await Promise.all(pendingStore.get().map((deletion) => deletion.commit()));
};

/**
 * Gibt alles Wartende auf, wenn die Anmeldung schon zu Ende ist: Löschen ginge nicht mehr, und die
 * Nachfrage beim Verlassen hielte das Neuladen auf.
 */
export const dropDeletions = (): void => update([]);

/** `events` ohne die, deren Löschen wartet. */
export const useShownEvents = <T extends CalendarEvent>(events: T[]): T[] => {
  const pending = pendingStore.use();
  return useMemo(
    () => events.filter((event) => !pending.some((deletion) => deletion.hides(event))),
    [events, pending],
  );
};
