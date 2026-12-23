/**
 * Keeps the KI-Spamfilter in Stalwart in line with the company's access to a language model
 * (ai-access.ts) and with what the server's environment sets (server/ai/policy.ts): Stalwart asks
 * the model itself and holds a copy of the access. Runs at the start and after the access changed.
 * What the Firmenverwaltung set up with a provider of the filter's own stays, unless the
 * environment allows only its access.
 */
import { type AiConnection, defaultModel, sameTarget } from "../ai/connection";
import type { AiPolicy } from "../ai/policy";
import type { Result } from "./accounts";
import type { EditionCheck } from "./edition";
import type { CompanySettings } from "./settings";
import { asksAccess, ownModelIn, type SpamAi, type SpamAiView, toView } from "./spam-ai";

type SyncDeps = {
  spamAi: SpamAi;
  ai: AiPolicy;
  settings: Pick<CompanySettings, "spamAiAccess">;
  edition: EditionCheck;
};

/** What Stalwart has, what it got from Kontext, and what is to be. */
type State = {
  view: Pick<SpamAiView, "enabled" | "external" | "model" | "mode">;
  /** Whether Kontext's model asks the access it got. */
  asksGiven: boolean;
  given: AiConnection | null;
  access: AiConnection | null;
  /** The environment sets the access: no other is allowed. */
  only: boolean;
  enabledFixed: boolean | null;
  modelFixed: string | null;
};

export type Step =
  | { do: "nothing" }
  | { do: "disable" }
  /** Off, and the copy of an access that is no longer the company's goes. */
  | { do: "remove" }
  | { do: "write"; access: AiConnection; model: string };

/** What brings Stalwart in line. Pure. */
export const nextStep = (state: State): Step => {
  const { view, given, access, only, enabledFixed, modelFixed } = state;
  const current = Boolean(given && access && sameTarget(given, access));
  const sameKey = current && given?.apiKey === access?.apiKey;
  const off: Step = given && !sameKey ? { do: "remove" } : { do: "disable" };
  if (enabledFixed === false || (!view.enabled && !enabledFixed))
    return view.enabled || off.do === "remove" ? off : { do: "nothing" };
  const onAccess = state.asksGiven && current && !view.external;
  const model = modelFixed ?? (onAccess ? view.model : access && defaultModel(access, "spamAi"));
  // A provider of its own, or a model an admin set in Stalwart, that the environment allows.
  if (view.enabled && !only && (view.external || !state.asksGiven)) return { do: "nothing" };
  if (view.enabled && onAccess && sameKey && model === view.model) return { do: "nothing" };
  if (access && model) return { do: "write", access, model };
  return view.enabled || off.do === "remove" ? off : { do: "nothing" };
};

const orThrow = (result: Result<null>) => {
  if (!result.ok) throw new Error(result.error);
};

export const createSpamAiSync =
  ({ spamAi, ai, settings, edition }: SyncDeps) =>
  async (): Promise<void> => {
    const [{ value: access, fixed: only }, given] = await Promise.all([
      ai.connection(),
      settings.spamAiAccess(),
    ]);
    const { enabled: enabledFixed, model: modelFixed } = ai.spamAi;
    // Nothing of Kontext's in Stalwart to keep up to date, and nothing the environment sets.
    if (!given && !only && enabledFixed === null) return;
    const running = await edition();
    if (running === "community") return;
    if (running === "unknown") throw new Error("Stalwart nennt seine Ausgabe nicht");
    const { models, spamAi: setting } = await spamAi.load();
    const view = toView(models, setting, given);
    const asksGiven = asksAccess(ownModelIn(models), given);
    const step = nextStep({ view, asksGiven, given, access, only, enabledFixed, modelFixed });
    if (step.do === "disable") orThrow(await spamAi.save({ enabled: false }, access));
    if (step.do === "remove") orThrow(await spamAi.remove());
    if (step.do === "write") {
      const { mode } = view;
      const input = { enabled: true, provider: "company", model: step.model, mode } as const;
      orThrow(await spamAi.save(input, step.access));
    }
  };

const RETRY_MS = 65_000;
const TRIES = 30;

/**
 * Runs it, and again every minute for half an hour while it fails: Stalwart may start after
 * Kontext, or be away while the access changes. The answer comes after the first try.
 */
export const persistently = (sync: () => Promise<void>, retryMs = RETRY_MS) => {
  // let: nur der jüngste Anlauf versucht es weiter, ein neuer löst ihn ab
  let latest = 0;
  const attempt = async (run: number, left: number): Promise<void> => {
    try {
      await sync();
    } catch (error) {
      console.warn(`KI-Spamfilter abgleichen: ${(error as Error).message}`);
      if (run !== latest || left <= 1) return;
      setTimeout(() => {
        if (run === latest) void attempt(run, left - 1);
      }, retryMs).unref();
    }
  };
  return (): Promise<void> => {
    latest += 1;
    return attempt(latest, TRIES);
  };
};
