/**
 * Exchange und ActiveSync in der Firmenverwaltung (unter „Sicherheit der Mails“): schaltet
 * Stalwarts `x:Exchange.enable` um (server/company/exchange.ts).
 */
import { getExchange, setExchange } from "@/company-core/api";
import { m } from "@/paraglide/messages";
import { SettingSwitchCard } from "./setting-switch-card";

export const EXCHANGE_QUERY_KEY = ["company", "exchange"] as const;

export const ExchangeSection = () => (
  <SettingSwitchCard
    queryKey={EXCHANGE_QUERY_KEY}
    load={getExchange}
    save={setExchange}
    title={m.company_exchange()}
    description={m.company_exchange_hint()}
    label={m.company_exchange_enabled()}
    unknown={m.company_exchange_unknown()}
  />
);
