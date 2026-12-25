/** Wie lange das Protokoll seine Einträge behält; eine kürzere Zeit löscht die älteren sofort. */
import { useState } from "react";
import { saveAuditRetention } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { retentionText } from "@/lib/chat-threads";
import { m } from "@/paraglide/messages";
import { AUDIT_DAYS } from "../../../server/company/audit-actions";

export const AuditRetention = ({ days }: { days: number }) => {
  const toast = useToast();
  const confirm = useConfirm();
  const save = useCompanyChange(saveAuditRetention);
  // Ohne eigene Wahl gilt der Wert vom Server: Beim Öffnen kommt nach dem gemerkten noch der aktuelle.
  const [choice, setChoice] = useState<number | null>(null);
  const chosen = choice ?? days;
  const shorter = chosen < days;

  const submit = async () => {
    const ask = {
      title: m.audit_keep_confirm({ time: retentionText(chosen) }),
      action: m.common_delete(),
      destructive: true,
    };
    if (shorter && !(await confirm(ask))) return;
    try {
      const { removed } = await save.mutateAsync(chosen);
      toast.show(removed ? m.audit_keep_removed({ count: removed }) : m.company_saved());
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <SettingsCard title={m.audit_keep_title()} description={m.audit_keep_hint()}>
      <Label>
        {m.audit_keep()}
        <Select
          value={String(chosen)}
          onValueChange={(value) => setChoice(Number(value))}
          options={AUDIT_DAYS.map((value) => ({
            value: String(value),
            label: retentionText(value),
          }))}
        />
      </Label>
      {shorter ? (
        <p className="m-0 text-[13px] text-warn">
          {m.audit_keep_warning({ time: retentionText(chosen) })}
        </p>
      ) : null}
      <div>
        <Button
          variant="primary"
          disabled={save.isPending || chosen === days}
          onClick={() => void submit()}
        >
          {m.company_save()}
        </Button>
      </div>
    </SettingsCard>
  );
};
