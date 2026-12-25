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
  /** Ob für die Domain ein Logo da war. */
  const check = async (domain: string): Promise<boolean> => {
    const answer = await fetchLogo(domain).catch(() => ({ reached: false, logo: null }));
    await store.checked(domain, answer);
    return answer.logo !== null;
  };

  const round = async (domains: string[]): Promise<boolean> => {
    const groups = Array.from({ length: Math.ceil(domains.length / AT_ONCE) }, (_, index) =>
      domains.slice(index * AT_ONCE, (index + 1) * AT_ONCE),
    );
    return foldInTurn(groups, false, async (found, group) => {
      const results = await Promise.all(group.map(check));
      return found || results.includes(true);
    });
  };

  const workOff = async () => {
    for (;;) {
      const domains = (await store.enabled()) ? await store.due(ROUND) : [];
      if (!domains.length) return;
      if (await round(domains)) changed();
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

  return { wake, tick, start };
};

export type LogoRunner = ReturnType<typeof createLogoRunner>;
