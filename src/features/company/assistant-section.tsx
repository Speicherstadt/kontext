/**
 * The assistant in the chat, set up in the Firmenverwaltung (server/company/assistant.ts) for
 * everyone: the API it asks, the model and the company's key, and whether it may be used. The key
 * is only typed in; afterwards the form shows its last four characters. What the server's
 * environment sets is only shown.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { m } from "@/paraglide/messages";
import { allowAssistant, getAssistant, removeAssistant, saveAssistant } from "./ai-api";
import {
  type AssistantForm,
  type AssistantProvider,
  type AssistantView,
  hasChanged,
  initialForm,
  keepsKey,
  missing,
  picksModel,
  requestOf,
  withProvider,
} from "./assistant";

const KEY = ["company", "assistant"];

/** Sonnet first: good answers at a moderate price; Haiku is cheaper, Opus more thorough. */
const MODELS = [
  { id: "claude-sonnet-5-5", label: () => m.company_assistant_sonnet() },
  { id: "claude-haiku-5-5", label: () => m.company_assistant_haiku() },
  { id: "claude-opus-5-5", label: () => m.company_assistant_opus() },
];

const PROVIDERS: { id: AssistantProvider; label: () => string }[] = [
  { id: "anthropic", label: m.company_assistant_anthropic },
  { id: "openai", label: m.company_assistant_openai },
];

const providerLabel = (provider: AssistantProvider) =>
  PROVIDERS.find(({ id }) => id === provider)!.label();

/** A change to the assistant; the form and the chat follow at once. */
const useAssistantChange = <T,>(
  change: (value: T) => Promise<AssistantView>,
  message: (next: AssistantView) => string,
) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (next) => {
      queryClient.setQueryData(KEY, next);
      // The chat asks whether there is an assistant: it shows or hides it.
      void queryClient.invalidateQueries({ queryKey: ["assistant"] });
      toast.show(message(next));
    },
    onError: useErrorToast(),
  });
};

export const AssistantSection = () => {
  const { data } = useQuery({ queryKey: KEY, queryFn: getAssistant });
  if (!data) return null;
  const { connection } = data;
  return (
    <SettingsCard title={m.company_assistant()} description={m.company_assistant_hint()}>
      {connection ? <AllowSwitch view={data} /> : null}
      {connection && data.connectionFixed ? (
        <p className="m-0 text-[13px] text-muted">
          {m.company_assistant_fixed({
            provider: connection.url || providerLabel(connection.provider),
            model: connection.model,
          })}
        </p>
      ) : (
        // A saved or removed connection starts the form over.
        <ConnectionForm key={JSON.stringify(connection)} view={data} />
      )}
      <p className="m-0 text-[13px] text-muted">{m.company_assistant_privacy()}</p>
    </SettingsCard>
  );
};

const AllowSwitch = ({ view }: { view: AssistantView }) => {
  const allow = useAssistantChange(allowAssistant, ({ enabled }) =>
    enabled ? m.company_assistant_now_on() : m.company_assistant_now_off(),
  );
  return (
    <div className="flex flex-col gap-1">
      <Switch
        checked={view.enabled}
        disabled={view.enabledFixed || allow.isPending}
        onChange={(enabled) => allow.mutate(enabled)}
      >
        <span className="text-[14px]">{m.company_assistant_allowed()}</span>
      </Switch>
      {view.enabledFixed ? (
        <p className="m-0 text-[13px] text-muted">{m.company_ai_fixed()}</p>
      ) : null}
    </div>
  );
};

const ConnectionForm = ({ view }: { view: AssistantView }) => {
  const [form, setForm] = useState(() => initialForm(view));
  const save = useAssistantChange(saveAssistant, () => m.company_saved());
  const remove = useAssistantChange(removeAssistant, () => m.company_assistant_removed());
  const busy = save.isPending || remove.isPending;
  return (
    <>
      <ConnectionFields form={form} view={view} onChange={setForm} />
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={busy || !hasChanged(form, view) || missing(form, view) !== null}
          onClick={() => save.mutate(requestOf(form))}
        >
          {m.company_save()}
        </Button>
        {view.connection ? (
          <Button variant="danger" disabled={busy} onClick={() => remove.mutate(undefined)}>
            {m.company_assistant_remove()}
          </Button>
        ) : null}
      </div>
    </>
  );
};

const keyPlaceholder = (form: AssistantForm, view: AssistantView) => {
  if (keepsKey(form, view)) return `…${view.connection?.keyEnd ?? ""}`;
  return form.provider === "anthropic" ? "sk-ant-…" : "";
};

const ConnectionFields = ({
  form,
  view,
  onChange,
}: {
  form: AssistantForm;
  view: AssistantView;
  onChange: (form: AssistantForm) => void;
}) => {
  const setUrl = (url: string) => {
    // From the list to the field and back: only Claude's own names are in the list.
    const listed = MODELS.some(({ id }) => id === form.model);
    const next = { ...form, url };
    onChange(picksModel(next) && !listed ? { ...next, model: MODELS[0]!.id } : next);
  };
  return (
    <>
      <Label>
        {m.company_assistant_provider()}
        <Select
          value={form.provider}
          onValueChange={(provider) => onChange(withProvider(form, provider, view))}
          options={PROVIDERS.map((option) => ({ value: option.id, label: option.label() }))}
        />
      </Label>
      <Label>
        {m.company_assistant_url()}
        <Input
          type="url"
          spellCheck={false}
          value={form.url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder={
            form.provider === "openai" ? "https://api.openai.com/v1" : "https://api.anthropic.com"
          }
        />
      </Label>
      <Label>
        {m.company_assistant_model()}
        {picksModel(form) ? (
          <Select
            value={form.model}
            onValueChange={(model) => onChange({ ...form, model })}
            options={MODELS.map((option) => ({ value: option.id, label: option.label() }))}
          />
        ) : (
          <Input
            value={form.model}
            spellCheck={false}
            onChange={(event) => onChange({ ...form, model: event.target.value })}
          />
        )}
      </Label>
      <Label>
        {m.company_assistant_key()}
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
};
