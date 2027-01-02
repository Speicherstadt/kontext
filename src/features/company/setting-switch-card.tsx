/**
 * Eine Karte der Verwaltung mit einem Schalter für eine Einstellung von Stalwart
 * (server/company/setting-switch.ts). Kann Kontext sie nicht lesen, sagt sie, was fehlt.
 */
import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompanyChange } from "@/company-core/queries";
import { SettingsCard } from "@/components/settings-card";
import { Switch } from "@/components/ui/switch";
import { useErrorToast } from "@/components/use-error-toast";
import type { SwitchView } from "../../../server/company/setting-switch";

export const SettingSwitchCard = ({
  queryKey,
  alsoChanged,
  load,
  save,
  title,
  description,
  label,
  unknown,
}: {
  queryKey: QueryKey;
  /** Was in der App außer dem Schalter selbst davon abhängt. */
  alsoChanged?: QueryKey;
  load: () => Promise<SwitchView>;
  save: (enabled: boolean) => Promise<SwitchView>;
  title: string;
  description: string;
  label: string;
  /** Steht da, wenn dem Server Rechte fehlen oder Stalwart zu alt ist. */
  unknown: string;
}) => {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey, queryFn: load });
  const toggle = useCompanyChange(save);
  const fail = useErrorToast();
  if (!data) return null;
  const refresh = () => {
    for (const key of [queryKey, alsoChanged])
      if (key) void queryClient.invalidateQueries({ queryKey: key });
  };

  return (
    <div className="mt-6 max-w-[640px]">
      <SettingsCard title={title} description={description}>
        {data.known ? null : (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {unknown}
          </p>
        )}
        <Switch
          checked={data.enabled}
          // Beim Speichern nicht gesperrt, sonst verlöre der Schalter den Fokus.
          disabled={!data.known}
          onChange={(enabled) => {
            if (!toggle.isPending) toggle.mutate(enabled, { onSuccess: refresh, onError: fail });
          }}
        >
          <span className="text-[14px]">{label}</span>
        </Switch>
      </SettingsCard>
    </div>
  );
};
