/**
 * KI-Spamfilter, in the Firmenverwaltung under „KI“: Stalwart Enterprise asks a language model
 * about mails its spam filter is unsure of (server/company/spam-ai.ts), at the company's access
 * (ai-access-section.tsx) or a provider of the filter's own. Only with Enterprise; with Community
 * the card says so and offers nothing. A key of its own is only typed in and stays in Stalwart;
 * the form learns only whether one is saved. What the server's environment sets is only shown.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useStalwartEdition } from "@/company-core/edition";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { m } from "@/paraglide/messages";
import { removeSpamAi, saveSpamAi, spamAi, useAiChange } from "./ai-api";
import {
  initialForm,
  keepsKey,
  MODEL_EXAMPLES,
  missing,
  modelFor,
  OLLAMA_URL_EXAMPLE,
  requestOf,
  type SpamAiForm,
  type SpamAiProvider,
  type SpamAiSource,
  type SpamAiView,
} from "./spam-ai";

const PROVIDERS: { id: SpamAiProvider; label: () => string }[] = [
  { id: "anthropic", label: m.company_spam_ai_anthropic },
  { id: "openai", label: m.company_spam_ai_openai },
  { id: "gemini", label: m.company_spam_ai_gemini },
  { id: "ollama", label: m.company_spam_ai_ollama },
];

/** The company's access first, where there is one; alone where the server sets it. */
const sourcesOf = ({ company, provider }: SpamAiView): { value: SpamAiSource; label: string }[] => [
  ...(company.recipient || provider === "company"
    ? [
        {
          value: "company" as const,
          label: m.company_spam_ai_company({ recipient: company.recipient ?? "–" }),
        },
      ]
    : []),
  ...(company.only ? [] : PROVIDERS.map(({ id, label }) => ({ value: id, label: label() }))),
];

export const SpamAiSection = () => {
  const edition = useStalwartEdition();
  if (edition === "community")
    return (
      <SettingsCard title={m.company_spam_ai()} description={m.company_spam_ai_community()}>
        {null}
      </SettingsCard>
    );
  return edition === "enterprise" ? <SpamAiLoader /> : null;
};

const SpamAiLoader = () => {
  const { data } = useQuery(spamAi);
  // Another access or a saved change starts the form over.
  return data ? <SpamAiCard key={JSON.stringify(data)} view={data} /> : null;
};

const SpamAiCard = ({ view }: { view: SpamAiView }) => {
  const [form, setForm] = useState<SpamAiForm>(() => initialForm(view));
  const change = (patch: Partial<SpamAiForm>) => setForm((current) => ({ ...current, ...patch }));
  const save = useAiChange(spamAi, saveSpamAi, () => m.company_saved());
  const remove = useAiChange(spamAi, removeSpamAi, () => m.company_spam_ai_removed());
  const busy = save.isPending || remove.isPending;
  const { enabledFixed } = view.company;

  return (
    <SettingsCard title={m.company_spam_ai()} description={m.company_spam_ai_hint()}>
      {view.known ? null : (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {m.company_spam_ai_unknown()}
        </p>
      )}
      {view.external ? (
        <p className="m-0 text-[13px] text-warn">{m.company_spam_ai_external()}</p>
      ) : null}
      <Switch
        checked={form.enabled}
        disabled={!view.known || busy || enabledFixed !== null}
        onChange={(enabled) => change({ enabled })}
      >
        <span className="text-[14px]">{m.company_spam_ai_enabled()}</span>
      </Switch>
      {enabledFixed === null ? null : (
        <p className="m-0 text-[13px] text-muted">{m.company_ai_fixed()}</p>
      )}
      {form.enabled ? <ModelFields form={form} view={view} change={change} /> : null}
      <p className="m-0 text-[13px] text-muted">{m.company_spam_ai_privacy()}</p>
      <div className="flex gap-2">
        {enabledFixed === false ? null : (
          <Button
            variant="primary"
            disabled={!view.known || busy || missing(form, view) !== null}
            onClick={() => save.mutate(requestOf(form))}
          >
            {m.company_save()}
          </Button>
        )}
        {view.provider && !enabledFixed ? (
          <Button variant="danger" disabled={busy} onClick={() => remove.mutate(undefined)}>
            {m.company_spam_ai_remove()}
          </Button>
        ) : null}
      </div>
    </SettingsCard>
  );
};

type FieldsProps = {
  form: SpamAiForm;
  view: SpamAiView;
  change: (patch: Partial<SpamAiForm>) => void;
};

const ModelFields = ({ form, view, change }: FieldsProps) => (
  <>
    <Label>
      {m.company_spam_ai_provider()}
      <Select
        value={form.provider}
        disabled={view.company.only}
        onValueChange={(provider) => change({ provider, model: modelFor(provider, view) })}
        options={sourcesOf(view)}
      />
    </Label>
    {view.company.only ? (
      <p className="m-0 text-[13px] text-muted">{m.company_spam_ai_company_only()}</p>
    ) : null}
    <Label>
      {m.company_spam_ai_model()}
      <Input
        value={form.model}
        spellCheck={false}
        disabled={view.company.modelFixed !== null}
        onChange={(event) => change({ model: event.target.value })}
        placeholder={form.provider === "company" ? "" : MODEL_EXAMPLES[form.provider]}
      />
    </Label>
    <OwnProviderField form={form} view={view} change={change} />
    <Label>
      {m.company_spam_ai_mode()}
      <Select
        value={form.mode}
        onValueChange={(mode) => change({ mode })}
        options={[
          { value: "automatic", label: m.company_spam_ai_automatic() },
          { value: "shadow", label: m.company_spam_ai_shadow() },
        ]}
      />
    </Label>
  </>
);

/** What a provider of the filter's own needs besides the model: its key, or Ollama's address. */
const OwnProviderField = ({ form, view, change }: FieldsProps) => {
  if (form.provider === "company") return null;
  return form.provider === "ollama" ? (
    <Label>
      {m.company_spam_ai_url()}
      <Input
        type="url"
        value={form.url}
        spellCheck={false}
        onChange={(event) => change({ url: event.target.value })}
        placeholder={OLLAMA_URL_EXAMPLE}
      />
    </Label>
  ) : (
    <Label>
      {m.company_spam_ai_key()}
      <Input
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={form.apiKey}
        onChange={(event) => change({ apiKey: event.target.value })}
        placeholder={keepsKey(form, view) ? m.company_spam_ai_key_saved() : ""}
      />
    </Label>
  );
};
