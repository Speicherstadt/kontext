/**
 * Ein gelöschter Termin wartet, solange die Meldung mit „Rückgängig“ steht: Bis dahin ist er nur
 * ausgeblendet, erst dann wird gelöscht und abgesagt (#539). Der Speicher gehört der App, nicht dem
 * Fenster oder Menü, das beim Löschen verschwindet.
 */
import { useMemo, useSyncExternalStore } from "react";
import type { CalendarEvent } from "@/lib/jscalendar";

type Deletion = {
  hides: (event: CalendarEvent) => boolean;
  /** Löscht sofort; ein zweiter Aufruf wartet nur auf den ersten. */
  commit: () => Promise<void>;
  /** Hält den Timer an, ohne zu löschen. */
  stop: () => void;
};

// Ersetzt statt verändert: useSyncExternalStore erkennt Änderungen an der Identität.
const store = { pending: [] as readonly Deletion[] };
const listeners = new Set<() => void>();
/** Laufende Löschungen; die nächste wartet auf sie, damit sie deren Änderung an der Serie sieht. */
const running = new Set<Promise<void>>();

/**
 * Wer den Tab in der Wartezeit schließt oder neu lädt, verlöre das Löschen: Der Browser fragt nach.
 * Beim Entladen zu löschen geht nicht, es sind mehrere Anfragen samt Absagen; wer trotzdem geht,
 * behält den Termin, und niemand bekommt eine Absage.
 */
const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

const update = (pending: readonly Deletion[]) => {
  store.pending = pending;
  if (pending.length) window.addEventListener("beforeunload", askBeforeLeaving);
  else window.removeEventListener("beforeunload", askBeforeLeaving);
  for (const listener of listeners) listener();
};

const forget = (deletion: Deletion) => update(store.pending.filter((one) => one !== deletion));

const inOrder = (run: () => Promise<void>): Promise<void> => {
  const next = Promise.allSettled([...running]).then(run);
  running.add(next);
  return next.finally(() => running.delete(next));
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
  const started: { commit?: Promise<void> } = {};
  const cancel = () => {
    if (started.commit) return;
    clearTimeout(timer);
    forget(deletion);
  };
  const deletion: Deletion = {
    hides,
    stop: () => clearTimeout(timer),
    commit: () => {
      clearTimeout(timer);
      onStart(cancel);
      started.commit ??= inOrder(async () => {
        await run();
      }).finally(() => forget(deletion));
      return started.commit;
    },
  };
  const timer = setTimeout(() => void deletion.commit(), delay);
  update([...store.pending, deletion]);
  return cancel;
};

/** Löscht alles Wartende sofort, z. B. vor dem Abmelden. */
export const flushDeletions = async (): Promise<void> => {
  await Promise.all(store.pending.map((deletion) => deletion.commit()));
};

/**
 * Gibt alles Wartende auf, wenn die Anmeldung schon zu Ende ist: Löschen ginge nicht mehr, und die
 * Nachfrage beim Verlassen hielte das Neuladen auf.
 */
export const dropDeletions = (): void => {
  for (const deletion of store.pending) deletion.stop();
  update([]);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `events` ohne die, deren Löschen wartet. */
export const useShownEvents = <T extends CalendarEvent>(events: T[]): T[] => {
  const pending = useSyncExternalStore(subscribe, () => store.pending);
  return useMemo(
    () => events.filter((event) => !pending.some((deletion) => deletion.hides(event))),
    [events, pending],
  );
};
