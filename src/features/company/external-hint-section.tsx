/**
 * Hinweis „Extern“ in the Firmenverwaltung: switched on for the whole company, with the partner
 * domains whose addresses count as inside like the company's own; below, the trusted domains
 * (#448), which stay outside but are no lookalike of an own or a partner domain.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { parseDomains } from "@/lib/external-hint";
import {
  EXTERNAL_HINT_KEY,
  type ExternalHint,
  saveExternalHint,
  saveTrustedDomains,
  useExternalHint,
} from "@/mail-core/external-hint";
import { m } from "@/paraglide/messages";

export const ExternalHintSection = () => {
  const { data } = useExternalHint();
  return data ? <ExternalHintForm hint={data} /> : null;
};

const same = (a: string[], b: string[]) => a.join("\n") === b.join("\n");

/** Saves what changed: the switch with the partners, and the trusted domains. */
const saveChanges = async (
  hint: ExternalHint,
  change: Pick<ExternalHint, "enabled" | "partners" | "trusted">,
) => {
  if (change.enabled !== hint.enabled || !same(change.partners, hint.partners))
    await saveExternalHint({ enabled: change.enabled, partners: change.partners });
  if (!same(change.trusted, hint.trusted)) await saveTrustedDomains(change.trusted);
};

/** A list of domains to type, one per line, with what is no domain named back. */
const DomainsField = ({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  hint: string;
}) => {
  const { invalid } = parseDomains(value);
  return (
    <>
      <Label>
        {label}
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          className="font-mono text-[13px]"
        />
      </Label>
      <p className="-mt-2 mb-0 text-[13px] text-muted">{hint}</p>
      {invalid.length ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {m.company_external_invalid({ domains: invalid.join(", ") })}
        </p>
      ) : null}
    </>
  );
};

const ExternalHintForm = ({ hint }: { hint: ExternalHint }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(hint.enabled);
  const [partners, setPartners] = useState(hint.partners.join("\n"));
  const [trusted, setTrusted] = useState(hint.trusted.join("\n"));
  const [parsedPartners, parsedTrusted] = [parseDomains(partners), parseDomains(trusted)];
  const change = { enabled, partners: parsedPartners.domains, trusted: parsedTrusted.domains };
  const save = useMutation({
    mutationFn: () => saveChanges(hint, change),
    onSuccess: () => toast.show(m.company_saved()),
    onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXTERNAL_HINT_KEY }),
  });
  const changed =
    enabled !== hint.enabled ||
    !same(change.partners, hint.partners) ||
    !same(change.trusted, hint.trusted);
  const invalid = parsedPartners.invalid.length + parsedTrusted.invalid.length > 0;

  return (
    <div className="flex max-w-[520px] flex-col gap-4">
      <p className="m-0 text-[13px] text-muted">{m.company_external_intro()}</p>
      <Switch checked={enabled} onChange={setEnabled}>
        <span className="text-[14px]">{m.company_external_enabled()}</span>
      </Switch>
      {hint.domains.length ? (
        <p className="m-0 text-[13px] text-muted">
          {m.company_external_own({ domains: hint.domains.join(", ") })}
        </p>
      ) : null}
      <DomainsField
        label={m.company_external_partners()}
        value={partners}
        onChange={setPartners}
        placeholder={m.company_external_partners_placeholder()}
        hint={m.company_external_partners_hint()}
      />
      <DomainsField
        label={m.company_trusted()}
        value={trusted}
        onChange={setTrusted}
        placeholder={m.company_trusted_placeholder()}
        hint={m.company_trusted_hint()}
      />
      <div>
        <Button
          variant="primary"
          disabled={save.isPending || !changed || invalid}
          onClick={() => save.mutate()}
        >
          {m.company_save()}
        </Button>
      </div>
    </div>
  );
};
