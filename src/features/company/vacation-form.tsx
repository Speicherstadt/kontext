/**
 * The out-of-office fields; the own settings and the Firmenverwaltung save it differently. A
 * deputy is named in the text, a Vorlage of the Firmenverwaltung fills it
 * (src/lib/vacation-template.ts); the text stays free to edit either way.
 */
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { DialogActions } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dateKey } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { type VacationForm as Form, withDeputy } from "@/lib/vacation";
import { deputyText, fillVacationTemplate, namesDeputy } from "@/lib/vacation-template";
import { m } from "@/paraglide/messages";
import { useVacationTemplates } from "./vacation-templates";

export type Colleague = { id: string; name: string; email: string };

/** The picked Vorlage: its text, and what it was filled to, to tell whether it was edited since. */
type Picked = { index: number; text: string; filled: string };

export const VacationForm = ({
  initial,
  onSave,
  saving,
  name,
  colleagues,
}: {
  initial: Form;
  onSave: (form: Form) => void;
  saving: boolean;
  /** The absent person's name, for {Name}. */
  name: string;
  /** Who can be named as the deputy. */
  colleagues: Colleague[];
}) => {
  const templates = useVacationTemplates();
  const [form, setForm] = useState<Form>(initial);
  const [deputyId, setDeputyId] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: "subject" | "text") => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const deputyOf = (id: string) => colleagues.find((colleague) => colleague.id === id) ?? null;
  /** A Vorlage without {Vertretung} still gets the deputy, in the own line. */
  const fill = (text: string, next: Form, id: string) => {
    const deputy = deputyOf(id);
    const filled = fillVacationTemplate(text, { name, to: next.to, deputy, locale: LOCALE });
    return namesDeputy(text) ? filled : withDeputy(filled, deputy);
  };

  const pick = (index: number) => {
    const template = templates[index];
    if (!template) return setPicked(null);
    const filled = fill(template.text, form, deputyId);
    setPicked({ index, text: template.text, filled });
    setForm({ ...form, text: filled });
  };

  /** The deputy a Vorlage wrote into the text is swapped for the new one, or gets the own line. */
  const renamedDeputy = (text: string, before: Colleague | null, after: Colleague | null) =>
    before && after && text.includes(deputyText(before))
      ? text.replaceAll(deputyText(before), deputyText(after))
      : withDeputy(text, after);

  /**
   * A new end date or deputy: a Vorlage not edited since is filled anew; otherwise the deputy
   * gets the own line in the text, as without Vorlagen.
   */
  const change = (next: Form, id: string) => {
    if (picked && form.text === picked.filled) {
      const filled = fill(picked.text, next, id);
      setPicked({ ...picked, filled });
      setForm({ ...next, text: filled });
    } else if (id !== deputyId) {
      setForm({ ...next, text: renamedDeputy(next.text, deputyOf(deputyId), deputyOf(id)) });
    } else {
      setForm(next);
    }
    setDeputyId(id);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.from && form.to && form.to < form.from) {
      setProblem(m.calendar_event_end_before_start());
      return;
    }
    setProblem(null);
    onSave(form);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex pointer-coarse:min-h-11 items-center gap-2.5 text-[16px] font-medium">
        <Checkbox
          checked={form.isEnabled}
          onChange={(e) => setForm((current) => ({ ...current, isEnabled: e.target.checked }))}
        />
        {m.settings_vacation_enable()}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Label>
          {m.settings_vacation_from()}
          <DateInput
            value={form.from}
            onChange={(from) => setForm((current) => ({ ...current, from }))}
            min={dateKey(new Date())}
          />
        </Label>
        <Label>
          {m.settings_vacation_to()}
          <DateInput value={form.to} onChange={(to) => change({ ...form, to }, deputyId)} />
        </Label>
      </div>
      <Label>
        {m.company_deputy()}
        <Select
          value={deputyId}
          onValueChange={(id) => change(form, id)}
          options={[
            { value: "", label: m.company_deputy_none() },
            ...colleagues.map((colleague) => ({
              value: colleague.id,
              label: colleague.name,
              hint: colleague.email,
            })),
          ]}
          showHint
        />
      </Label>
      {templates.length ? (
        <Label>
          {m.vacation_template()}
          <Select
            value={picked ? String(picked.index) : ""}
            onValueChange={(value) => pick(value ? Number(value) : -1)}
            options={[
              { value: "", label: m.vacation_template_own() },
              ...templates.map((template, index) => ({
                value: String(index),
                label: template.title,
              })),
            ]}
          />
        </Label>
      ) : null}
      <Label>
        {m.mail_subject()}
        <Input
          value={form.subject}
          onChange={set("subject")}
          placeholder={m.settings_vacation_subject_placeholder()}
        />
      </Label>
      <Label>
        {m.settings_vacation_message()}
        <Textarea
          value={form.text}
          onChange={set("text")}
          rows={6}
          placeholder={m.settings_vacation_message_placeholder()}
        />
      </Label>
      {/* In den Einstellungen links wie bei den Karten daneben. */}
      <DialogActions problem={problem} className="justify-start in-data-dialog:justify-end">
        <Button type="submit" variant="primary" disabled={saving}>
          {m.contacts_save()}
        </Button>
      </DialogActions>
    </form>
  );
};
