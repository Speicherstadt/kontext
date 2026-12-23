/**
 * KI-Agenten in the Firmenverwaltung: whether people may connect agents of their own over MCP
 * (server/company/agents.ts). Switching off disconnects everyone's, so it asks first.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SettingsCard } from "@/components/settings-card";
import { useConfirm } from "@/components/ui/confirm";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { CONNECTIONS_KEY } from "@/features/agents/api";
import { m } from "@/paraglide/messages";
import { allowAgents, getAgents } from "./ai-api";

const KEY = ["company", "agents"];

export const AgentsSwitchSection = () => {
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: getAgents });
  const allow = useMutation({
    mutationFn: allowAgents,
    onSuccess: (next) => {
      queryClient.setQueryData(KEY, next);
      // The own settings show or hide "KI-Agenten" at once.
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      toast.show(next.enabled ? m.company_agents_now_on() : m.company_agents_now_off());
    },
    onError: useErrorToast(),
  });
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
