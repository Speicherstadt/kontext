/**
 * The assistant in the chat, switched on in the Firmenverwaltung (server/company/assistant.ts) for
 * everyone, with the model it asks at the company's access (ai-access-section.tsx). What the
 * server's environment sets is only shown.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { m } from "@/paraglide/messages";
import type { AssistantView } from "../../../server/company/assistant";
import { assistant, saveAssistant, useAiChange } from "./ai-api";

/** Sonnet first: good answers at a moderate price; Haiku is cheaper, Opus more thorough. */
const MODELS = [
  { id: "claude-sonnet-5-5", label: () => m.company_assistant_sonnet() },
  { id: "claude-haiku-5-5", label: () => m.company_assistant_haiku() },
  { id: "claude-opus-5-5", label: () => m.company_assistant_opus() },
];

export const AssistantSection = () => {
  const { data } = useQuery(assistant);
  if (!data) return null;
  return (
    <SettingsCard title={m.company_assistant()} description={m.company_assistant_hint()}>
      {data.recipient ? (
        // Another access or a saved change starts the form over.
        <AssistantForm key={JSON.stringify(data)} view={data} />
      ) : (
        <p className="m-0 text-[14px]">{m.company_ai_needs_access()}</p>
      )}
    </SettingsCard>
  );
};

const AssistantForm = ({ view }: { view: AssistantView }) => {
  const [enabled, setEnabled] = useState(view.enabled);
  const [model, setModel] = useState(view.model);
  const save = useAiChange(assistant, saveAssistant, () => m.company_saved());
  const changed = enabled !== view.enabled || (enabled && model.trim() !== view.model);
  const fixed = view.enabledFixed && (view.modelFixed || !view.enabled);
  return (
    <>
      <Switch
        checked={enabled}
        disabled={view.enabledFixed || save.isPending}
        onChange={setEnabled}
      >
        <span className="text-[14px]">{m.company_assistant_allowed()}</span>
      </Switch>
      {enabled ? (
        <Label>
          {m.company_assistant_model()}
          {view.picksModel && !view.modelFixed ? (
            <Select
              value={model}
              onValueChange={setModel}
              options={MODELS.map((option) => ({ value: option.id, label: option.label() }))}
            />
          ) : (
            <Input
              value={model}
              spellCheck={false}
              disabled={view.modelFixed}
              onChange={(event) => setModel(event.target.value)}
            />
          )}
        </Label>
      ) : null}
      {view.enabledFixed || view.modelFixed ? (
        <p className="m-0 text-[13px] text-muted">{m.company_ai_fixed()}</p>
      ) : null}
      {fixed ? null : (
        <Button
          variant="primary"
          className="self-start"
          disabled={save.isPending || !changed || (enabled && !model.trim())}
          onClick={() =>
            save.mutate(enabled ? { enabled, model: model.trim() } : { enabled: false })
          }
        >
          {m.company_save()}
        </Button>
      )}
    </>
  );
};
