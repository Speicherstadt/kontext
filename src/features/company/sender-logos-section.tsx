/** Logos der Absender in der Firmenverwaltung: ob Kontext sie holt und zeigt (server/logos/). */
import { useQuery } from "@tanstack/react-query";
import { getSenderLogos, setSenderLogos } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { SettingsCard } from "@/components/settings-card";
import { useHint } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { m } from "@/paraglide/messages";

export const SenderLogosSection = () => {
  const { data } = useQuery({ queryKey: ["company", "sender-logos"], queryFn: getSenderLogos });
  const toggle = useCompanyChange(setSenderLogos);
  const toast = useToast();
  const fail = useErrorToast();
  const { describedBy, hint } = useHint(m.company_logos_hint());
  if (!data) return null;
  const change = (enabled: boolean) => {
    // Nicht `disabled`: Der Knopf verlöre den Fokus, sobald man ihn mit der Tastatur drückt.
    if (toggle.isPending) return;
    toggle.mutate(enabled, { onSuccess: () => toast.show(m.company_saved()), onError: fail });
  };
  return (
    <SettingsCard title={m.company_logos()}>
      <Switch checked={data.enabled} onChange={change} aria-describedby={describedBy}>
        <span className="text-[14px]">{m.company_logos_enabled()}</span>
      </Switch>
      {hint}
    </SettingsCard>
  );
};
