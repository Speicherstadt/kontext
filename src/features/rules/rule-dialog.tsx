/**
 * One rule to write or change: "Wenn" with its conditions, "Dann" with what happens to the mail.
 * Opened from the settings and from a mail ("Regel erstellen …", with its sender filled in).
 */
import { Plus, X } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { useHint } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { COLOR_STYLES } from "@/lib/categories";
import { cn } from "@/lib/cn";
import {
  cleanRule,
  emptyCondition,
  operatorsFor,
  RULE_FIELDS,
  type Rule,
  type RuleCondition,
  type RuleField,
  type RuleOperator,
  ruleProblem,
  upsertRule,
} from "@/lib/rules";
import { m } from "@/paraglide/messages";
import { type RulesStore, usePersonalRules } from "./queries";

const ConditionRow = ({
  condition,
  onChange,
  onRemove,
}: {
  condition: RuleCondition;
  onChange: (condition: RuleCondition) => void;
  onRemove?: () => void;
}) => {
  const operators = operatorsFor(condition.field);
  const setField = (field: RuleField) =>
    onChange({
      ...condition,
      field,
      // An operator the new field does not offer ("ist genau" for the text) falls back to "enthält".
      operator: operatorsFor(field).some((entry) => entry.operator === condition.operator)
        ? condition.operator
        : "contains",
    });
  return (
    <div className="grid grid-cols-[1fr_1fr_auto] gap-2 md:grid-cols-[124px_144px_1fr_auto]">
      <Select
        aria-label={m.rules_field()}
        value={condition.field}
        onValueChange={(field) => setField(field as RuleField)}
        options={RULE_FIELDS.map(({ field, label }) => ({ value: field, label: label() }))}
      />
      <Select
        aria-label={m.rules_operator()}
        value={condition.operator}
        onValueChange={(operator) => onChange({ ...condition, operator: operator as RuleOperator })}
        options={operators.map(({ operator, label }) => ({ value: operator, label }))}
      />
      <Input
        aria-label={m.rules_value()}
        value={condition.value}
        onChange={(e) => onChange({ ...condition, value: e.target.value })}
        placeholder={condition.field === "from" ? "steuerbuero-kraus.de" : ""}
        className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto"
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.rules_remove_condition()}
        disabled={!onRemove}
        onClick={onRemove}
        className="col-start-3 row-start-1 md:col-start-4"
      >
        <X size={16} />
      </Button>
    </div>
  );
};

/** A checkbox for an action, with its own fields below while it is on. */
const Action = ({
  label,
  checked,
  onChange,
  describedBy,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The hint to the checkbox (`useHint`). */
  describedBy?: string;
  children?: ReactNode;
}) => (
  <div className="flex flex-col gap-2">
    <label className="flex items-center gap-2.5 text-[14px]">
      <Checkbox
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={describedBy}
      />
      {label}
    </label>
    {checked && children ? <div className="pl-[26px]">{children}</div> : null}
  </div>
);

/** Die Adresse zum Weiterleiten; der Hinweis darunter beschreibt das Feld. */
const ForwardAddress = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) => {
  const hint = useHint(m.rules_action_forward_hint());
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        type="email"
        aria-label={m.rules_forward_address()}
        aria-describedby={hint.describedBy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="name@firma.de"
      />
      {hint.hint}
    </div>
  );
};

/** „Auch auf die Mails anwenden, die schon im Posteingang liegen“ mit seinem Hinweis. */
const ApplyExisting = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const hint = useHint(m.rules_apply_hint());
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-subtle px-3 py-2.5">
      <Action
        label={m.rules_apply_existing()}
        checked={checked}
        onChange={onChange}
        describedBy={hint.describedBy}
      />
      <div className="pl-[26px]">{hint.hint}</div>
    </div>
  );
};

const Heading = ({ children }: { children: ReactNode }) => (
  <span className="text-[12px] font-medium text-muted">{children}</span>
);

export const RuleDialog = ({
  store,
  initial,
  onClose,
}: {
  store: RulesStore;
  /** A new rule (not yet in the list) or one to change. */
  initial: Rule;
  onClose: () => void;
}) => {
  const toast = useToast();
  const { rules, folders, categories } = store;
  const toggleCategory = (keyword: string) =>
    set({
      categories: rule.categories.includes(keyword)
        ? rule.categories.filter((candidate) => candidate !== keyword)
        : [...rule.categories, keyword],
    });
  const [rule, setRule] = useState(initial);
  const [applyNow, setApplyNow] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = !rules?.some((candidate) => candidate.id === initial.id);
  const set = (patch: Partial<Rule>) => setRule((current) => ({ ...current, ...patch }));
  const setCondition = (index: number, condition: RuleCondition) =>
    set({ conditions: rule.conditions.map((c, i) => (i === index ? condition : c)) });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = ruleProblem(rule);
    setProblem(found);
    if (found || !rules) return;
    const saved = cleanRule(rule);
    try {
      await store.save(upsertRule(rules, saved));
      if (!applyNow) {
        toast.show(m.rules_saved());
        onClose();
        return;
      }
      const changed = await store.apply(saved);
      toast.show(
        changed === 0
          ? m.rules_saved_none()
          : changed === 1
            ? m.rules_saved_applied_one()
            : m.rules_saved_applied({ count: changed }),
      );
      onClose();
    } catch (error) {
      setProblem(m.common_error({ message: (error as Error).message }));
    }
  };

  const remove = async () => {
    if (!rules) return;
    try {
      await store.save(rules.filter((candidate) => candidate.id !== rule.id));
      toast.show(m.rules_deleted());
      onClose();
    } catch (error) {
      setProblem(m.common_error({ message: (error as Error).message }));
    }
  };

  const chooseFolder = (id: string) => {
    const folder = folders.find((candidate) => candidate.id === id);
    set({ moveTo: folder ? { id: folder.id, path: folder.path } : null });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={isNew ? m.rules_new_title() : m.rules_edit_title()}
      className="md:w-[min(600px,calc(100vw-32px))]"
    >
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        <Label>
          {m.rules_name()}
          <Input value={rule.name} onChange={(e) => set({ name: e.target.value })} />
        </Label>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <div className="flex items-center gap-2">
            <Heading>{m.rules_when()}</Heading>
            {rule.conditions.length > 1 ? (
              <Select
                aria-label={m.rules_when()}
                value={rule.match}
                onValueChange={(match) => set({ match: match as Rule["match"] })}
                size="sm"
                className="w-auto"
                options={[
                  { value: "all", label: m.rules_match_all() },
                  { value: "any", label: m.rules_match_any() },
                ]}
              />
            ) : null}
          </div>
          {rule.conditions.map((condition, index) => (
            <ConditionRow
              // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no id; rows only change in place or at the end
              key={index}
              condition={condition}
              onChange={(next) => setCondition(index, next)}
              onRemove={
                rule.conditions.length > 1
                  ? () => set({ conditions: rule.conditions.filter((_, i) => i !== index) })
                  : undefined
              }
            />
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => set({ conditions: [...rule.conditions, emptyCondition()] })}
          >
            <Plus size={14} /> {m.rules_add_condition()}
          </Button>
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
          <Heading>{m.rules_then()}</Heading>
          <Action
            label={m.rules_action_move()}
            checked={rule.moveTo !== null}
            onChange={(on) => chooseFolder(on ? (folders[0]?.id ?? "") : "")}
          >
            <Select
              aria-label={m.rules_choose_folder()}
              value={rule.moveTo?.id ?? ""}
              onValueChange={chooseFolder}
              options={folders.map((folder) => ({
                value: folder.id,
                label: folder.name,
                hint: folder.parent,
              }))}
              showHint
            />
          </Action>
          <Action
            label={m.rules_action_read()}
            checked={rule.markRead}
            onChange={(markRead) => set({ markRead })}
          />
          <Action
            label={m.rules_action_flag()}
            checked={rule.flag}
            onChange={(flag) => set({ flag })}
          />
          <Action
            label={m.rules_action_task()}
            checked={rule.createTask}
            onChange={(createTask) => set({ createTask })}
          />
          {categories.length ? (
            <Action
              label={m.rules_action_category()}
              checked={rule.categories.length > 0}
              onChange={(on) => set({ categories: on ? [categories[0]!.keyword] : [] })}
            >
              <div className="flex flex-wrap gap-1.5">
                {categories.map((category) => {
                  const on = rule.categories.includes(category.keyword);
                  return (
                    <button
                      key={category.keyword}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleCategory(category.keyword)}
                      className={cn(
                        "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px]",
                        on
                          ? cn("border-transparent font-medium", COLOR_STYLES[category.color].chip)
                          : "border-border text-muted hover:bg-hover",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("size-2 rounded-full", COLOR_STYLES[category.color].dot)}
                      />
                      {category.name}
                    </button>
                  );
                })}
              </div>
            </Action>
          ) : null}
          <Action
            label={m.rules_action_forward()}
            checked={rule.forwardTo !== null}
            onChange={(on) => set({ forwardTo: on ? "" : null })}
          >
            <ForwardAddress
              value={rule.forwardTo ?? ""}
              onChange={(forwardTo) => set({ forwardTo })}
            />
          </Action>
          <div className="border-t border-border pt-3">
            <Action
              label={m.rules_action_stop()}
              checked={rule.stop}
              onChange={(stop) => set({ stop })}
            />
          </div>
        </fieldset>

        <ApplyExisting checked={applyNow} onChange={setApplyNow} />

        {problem ? (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {problem}
          </p>
        ) : null}
        <DialogActions
          leading={
            isNew ? null : (
              <Button
                variant="danger"
                disabled={store.saving}
                onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
              >
                {confirmDelete ? m.rules_delete_really() : m.rules_delete()}
              </Button>
            )
          }
        >
          <Button variant="ghost" onClick={onClose}>
            {m.rules_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={store.saving || !rules}>
            {m.rules_save()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

/** For a rule of the own mailbox, e.g. from a mail; loads the rules only when it opens. */
export const OwnRuleDialog = (props: { initial: Rule; onClose: () => void }) => {
  const store = usePersonalRules();
  return <RuleDialog store={store} {...props} />;
};
