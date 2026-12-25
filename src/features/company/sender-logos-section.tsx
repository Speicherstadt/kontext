/** Logos der Absender in der Firmenverwaltung: ob Kontext sie holt und zeigt (server/logos/). */
import { useQuery } from "@tanstack/react-query";
import { getSenderLogos, setSenderLogos } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { SettingsCard } from "@/components/settings-card";
import { Switch } from "@/components/ui/switch";
import { useErrorToast } from "@/components/use-error-toast";
import { m } from "@/paraglide/messages";

export const SenderLogosSection = () => {
  const { data } = useQuery({ queryKey: ["company", "sender-logos"], queryFn: getSenderLogos });
  const toggle = useCompanyChange(setSenderLogos);
  const fail = useErrorToast();
  if (!data) return null;
  return (
    <SettingsCard title={m.company_logos()} description={m.company_logos_hint()}>
      <Switch
        checked={data.enabled}
        disabled={toggle.isPending}
        onChange={(enabled) => toggle.mutate(enabled, { onError: fail })}
      >
        <span className="text-[14px]">{m.company_logos_enabled()}</span>
      </Switch>
    </SettingsCard>
  );
};
