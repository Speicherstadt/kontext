/**
 * KI-Agenten in the Firmenverwaltung: whether people may connect agents of their own over MCP
 * (server/company/agents.ts). Switching off disconnects everyone's, so it asks first.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { CONNECTIONS_KEY } from "@/features/agents/api";
import { m } from "@/paraglide/messages";
import { allowAgents, getAgents } from "./ai-api";
import { ConfirmButton } from "./fields";

const KEY = ["company", "agents"];

export const AgentsSwitchSection = () => {
  const toast = useToast();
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

  return (
    <SettingsCard title={m.settings_agents()} description={m.company_agents_hint()}>
      <p className="m-0 text-[14px]">
        {data.enabled ? m.company_agents_on() : m.company_agents_off()}
      </p>
      {data.fixed ? (
        <p className="m-0 text-[13px] text-muted">{m.company_ai_fixed()}</p>
      ) : data.enabled ? (
        <ConfirmButton
          danger
          label={m.company_agents_switch_off()}
          question={m.company_agents_question()}
          disabled={allow.isPending}
          onConfirm={() => allow.mutate(false)}
        />
      ) : (
        <Button
          variant="outline"
          className="self-start"
          disabled={allow.isPending}
          onClick={() => allow.mutate(true)}
        >
          {m.company_agents_switch_on()}
        </Button>
      )}
    </SettingsCard>
  );
};
