/**
 * KI-Agenten in the Firmenverwaltung: whether people may connect agents of their own over MCP
 * (server/company/agents.ts). Switching off disconnects everyone's, so it asks first.
 */
import { useQuery } from "@tanstack/react-query";
import { SettingsCard } from "@/components/settings-card";
import { useConfirm } from "@/components/ui/confirm";
import { Switch } from "@/components/ui/switch";
import { m } from "@/paraglide/messages";
import { agents, allowAgents, useAiChange } from "./ai-api";

export const AgentsSwitchSection = () => {
  const confirm = useConfirm();
  const { data } = useQuery(agents);
  const allow = useAiChange(agents, allowAgents, ({ enabled }) =>
    enabled ? m.company_agents_now_on() : m.company_agents_now_off(),
  );
  if (!data) return null;

  const change = async (enabled: boolean) => {
    const sure =
      enabled ||
      (await confirm({
        title: m.company_agents_question(),
        action: m.company_agents_switch_off(),
      }));
    if (sure) allow.mutate(enabled);
  };

  return (
    <SettingsCard title={m.settings_agents()} description={m.company_agents_hint()}>
      <div className="flex flex-col gap-1">
        <Switch
          checked={data.enabled}
          disabled={data.fixed || allow.isPending}
          onChange={(enabled) => void change(enabled)}
        >
          <span className="text-[14px]">{m.company_agents_allowed()}</span>
        </Switch>
        {data.fixed ? <p className="m-0 text-[13px] text-muted">{m.company_ai_fixed()}</p> : null}
      </div>
    </SettingsCard>
  );
};
