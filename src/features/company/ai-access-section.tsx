/**
 * The company's access to a language model, set up in the Firmenverwaltung for everyone
 * (server/company/ai-access.ts): provider, address and key, which the assistant in the chat and
 * the KI-Spamfilter use. The key is only typed in; afterwards the form shows its last four
 * characters. What the server's environment sets is only shown.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { m } from "@/paraglide/messages";
import {
  type AiAccessForm,
  type AiAccessView,
  type AiProvider,
  canSave,
  initialForm,
  keepsKey,
  requestOf,
  withProvider,
} from "./ai-access";
import { aiAccess, removeAiAccess, saveAiAccess, useAiChange } from "./ai-api";

const PROVIDERS: { id: AiProvider; label: () => string; url: string }[] = [
  { id: "anthropic", label: m.company_ai_access_anthropic, url: "https://api.anthropic.com" },
  { id: "openai", label: m.company_ai_access_openai, url: "https://api.openai.com/v1" },
];

export const AiAccessSection = () => {
  const { data } = useQuery(aiAccess);
  if (!data) return null;
  const { connection } = data;
  return (
    <SettingsCard title={m.company_ai_access()} description={m.company_ai_access_hint()}>
      {connection && data.fixed ? (
        <p className="m-0 text-[14px]">
          {m.company_ai_access_fixed({
            provider: connection.url || (connection.provider === "openai" ? "OpenAI" : "Claude"),
          })}
        </p>
      ) : (
        // A saved or removed access starts the form over.
        <AccessForm key={JSON.stringify(connection)} view={data} />
      )}
      <p className="m-0 text-[13px] text-muted">{m.company_ai_access_privacy()}</p>
    </SettingsCard>
  );
};

const AccessForm = ({ view }: { view: AiAccessView }) => {
  const [form, setForm] = useState(() => initialForm(view));
  const confirm = useConfirm();
  const save = useAiChange(aiAccess, saveAiAccess, () => m.company_saved());
  const remove = useAiChange(aiAccess, removeAiAccess, () => m.company_ai_access_removed());
  const busy = save.isPending || remove.isPending;
  const askAndRemove = async () => {
    const sure = await confirm({
      title: m.company_ai_access_remove_question(),
      action: m.company_ai_access_remove(),
      destructive: true,
    });
    if (sure) remove.mutate(undefined);
  };
  return (
    <>
      <AccessFields form={form} view={view} onChange={setForm} />
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={busy || !canSave(form, view)}
          onClick={() => save.mutate(requestOf(form))}
        >
          {m.company_save()}
        </Button>
        {view.connection ? (
          <Button variant="danger" disabled={busy} onClick={() => void askAndRemove()}>
            {m.company_ai_access_remove()}
          </Button>
        ) : null}
      </div>
    </>
  );
};

const keyPlaceholder = (form: AiAccessForm, view: AiAccessView) => {
  if (keepsKey(form, view)) return `…${view.connection?.keyEnd ?? ""}`;
  return form.provider === "anthropic" ? "sk-ant-…" : "";
};

const AccessFields = ({
  form,
  view,
  onChange,
}: {
  form: AiAccessForm;
  view: AiAccessView;
  onChange: (form: AiAccessForm) => void;
}) => (
  <>
    <Label>
      {m.company_ai_access_provider()}
      <Select
        value={form.provider}
        onValueChange={(provider) => onChange(withProvider(form, provider, view))}
        options={PROVIDERS.map((option) => ({ value: option.id, label: option.label() }))}
      />
    </Label>
    <Label>
      {m.company_ai_access_url()}
      <Input
        type="url"
        spellCheck={false}
        value={form.url}
        onChange={(event) => onChange({ ...form, url: event.target.value })}
        placeholder={PROVIDERS.find(({ id }) => id === form.provider)?.url}
      />
    </Label>
    <Label>
      {m.company_ai_access_key()}
      <Input
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={form.apiKey}
        onChange={(event) => onChange({ ...form, apiKey: event.target.value })}
        placeholder={keyPlaceholder(form, view)}
      />
    </Label>
  </>
);
