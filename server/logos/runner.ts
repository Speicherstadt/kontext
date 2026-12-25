/**
 * Sieht auf den Websites der angefragten Domains nach ihrem Logo: gleich, wenn eine neue dazukommt,
 * und sonst nach Zeitplan. Nie, weil jemand eine Mail öffnet: Die Firma sieht nur den Server, und an
 * den Zeiten nicht, wann wer was liest.
 */
import { foldInTurn } from "../in-turn";
import type { FetchLogo } from "./fetch-logo";
import type { LogoStore } from "./store";

const TICK_MS = 15 * 60_000;
/** Nach so vielen Domains erfahren die Apps, was dazugekommen ist. */
const ROUND = 40;
const AT_ONCE = 4;

export const createLogoRunner = ({
  store,
  fetchLogo,
  changed,
}: {
  store: LogoStore;
  fetchLogo: FetchLogo;
  /** Es gibt neue Logos. */
  changed: () => void;
}) => {
  // let: Bricht ab, was gerade läuft; nach jedem Anhalten ein neuer für den nächsten Durchgang.
  let halt = new AbortController();
  /** Hält an, was läuft, auch offene Verbindungen: Die Logos sind ausgeschaltet. */
  const stop = () => {
    halt.abort();
    halt = new AbortController();
  };

  /** Ob für die Domain ein Logo da war. Angehalten zählt kein Ergebnis mehr. */
  const check = async (domain: string, stopped: AbortSignal): Promise<boolean> => {
    if (stopped.aborted) return false;
    const answer = await fetchLogo(domain, stopped).catch(() => ({ reached: false, logo: null }));
    if (stopped.aborted) return false;
    await store.checked(domain, answer);
    return answer.logo !== null;
  };

  const round = async (domains: string[], stopped: AbortSignal): Promise<boolean> => {
    const groups = Array.from({ length: Math.ceil(domains.length / AT_ONCE) }, (_, index) =>
      domains.slice(index * AT_ONCE, (index + 1) * AT_ONCE),
    );
    return foldInTurn(groups, false, async (found, group) => {
      const results = await Promise.all(group.map((domain) => check(domain, stopped)));
      return found || results.includes(true);
    });
  };

  const workOff = async () => {
    for (;;) {
      // Vor dem Blick auf den Schalter: Geht er danach aus, hält das diese Runde an.
      const { signal } = halt;
      const domains = (await store.enabled()) ? await store.due(ROUND) : [];
      if (!domains.length) return;
      if (await round(domains, signal)) changed();
    }
  };

  // let: Der laufende Durchgang, damit nie zwei dieselbe Website abfragen; leer dazwischen.
  let running: Promise<void> | null = null;
  /** Arbeitet ab, was ansteht; läuft schon ein Durchgang, nimmt er es mit. */
  const wake = (): Promise<void> => {
    running ??= workOff()
      .catch((error: Error) => console.warn(`Logos: ${error.message}`))
      .finally(() => {
        running = null;
      });
    return running;
  };

  const tick = async () => {
    await store.forget();
    await wake();
  };

  const start = () => {
    const run = () => void tick().catch((error: Error) => console.warn(`Logos: ${error.message}`));
    run();
    return setInterval(run, TICK_MS);
  };

  return { wake, stop, tick, start };
};

export type LogoRunner = ReturnType<typeof createLogoRunner>;
