/**
 * Exchange und ActiveSync (neu in Stalwart 1.2): schaltet `x:Exchange.enable` um (EWS, MAPI über
 * HTTP, ActiveSync, Autodiscover; `Exchange` in `crates/registry/src/schema/structs.rs`,
 * `ExchangeConfig::parse` in `crates/common/src/config/exchange.rs`). Rechte: `sysExchangeGet`,
 * `sysExchangeUpdate`, `actionReloadSettings` (`server/stalwart-rights.ts`).
 */
import type { CompanyDeps } from "./context";
import type { Invocation } from "./management";
import { createSettingSwitch } from "./setting-switch";

export const createExchange = (request: (methodCalls: Invocation[]) => Promise<Invocation[]>) =>
  createSettingSwitch(request, "x:Exchange", "enable");

/** Liest den Exchange-Status für jeden angemeldeten Benutzer (für Einstellungen → Synchronisieren). */
export const readExchange = (deps: CompanyDeps) => async (raw: globalThis.Request) => {
  if (!(await deps.currentEmail(raw))) return null;
  return deps.exchange ? deps.exchange.read() : { known: false, enabled: false };
};
