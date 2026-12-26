/** Welche Signatur an einer Adresse für neue Mails und welche für Antworten gilt. */
import { Field } from "@/components/ui/field";
import { Select, type SelectEntry } from "@/components/ui/select";
import { NO_SIGNATURE, SAME_AS_NEW } from "@/lib/signature-book";
import type { SignatureOption } from "@/mail-core/signature/choice";
import { m } from "@/paraglide/messages";

const choice = ({ id, name, kind }: SignatureOption) => ({
  value: id,
  label: kind === "address" ? m.signatures_address() : name,
});

/** Die Auswahl, in Gruppen nur, wenn es eigene und Vorlagen der Firma gibt. */
const entries = (options: SignatureOption[]): SelectEntry[] => {
  const shown = options.filter(({ html }) => html);
  const own = shown.filter(({ kind }) => kind !== "company").map(choice);
  const company = shown.filter(({ kind }) => kind === "company").map(choice);
  return own.length && company.length
    ? [
        { label: m.signatures_mine(), options: own },
        { label: m.signatures_company(), options: company },
      ]
    : [...own, ...company];
};

type Props = { options: SignatureOption[]; value: string; onChange: (id: string) => void };

export const NewDefault = ({ options, value, onChange, hint }: Props & { hint?: string }) => (
  <Field label={m.signatures_default_new()} hint={hint}>
    <Select
      value={value}
      onValueChange={onChange}
      options={[{ value: NO_SIGNATURE, label: m.signatures_none() }, ...entries(options)]}
    />
  </Field>
);

export const ReplyDefault = ({ options, value, onChange }: Props) => (
  <Field label={m.signatures_default_reply()}>
    <Select
      value={value}
      onValueChange={onChange}
      options={[
        { value: SAME_AS_NEW, label: m.signatures_same() },
        { value: NO_SIGNATURE, label: m.signatures_none() },
        // Die der Adresse steht nur in der Identität; für Antworten gibt es sie als „Wie bei neuen“.
        ...entries(options.filter(({ kind }) => kind !== "address")),
      ]}
    />
  </Field>
);
