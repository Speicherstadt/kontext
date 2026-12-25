/** The company's signature templates; the one for new mails goes into every sender address on request. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getSignature, type SignatureTemplates, saveSignature } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  freeSignatureName,
  NO_SIGNATURE,
  SAME_AS_NEW,
  type StoredSignature,
} from "@/lib/signature-book";
import { SignatureForm } from "@/mail-core/signature/signature-form";
import { SignatureInput } from "@/mail-core/signature/signature-input";
import { SignatureList } from "@/mail-core/signature/signature-list";
import { useSignature } from "@/mail-core/signature/use-signature";
import { m } from "@/paraglide/messages";
import { fillHtml } from "../../../server/company/signature";
import { ConfirmButton } from "./fields";

/** The preview with somebody's details in place of the placeholders. */
const withSample = (html: string) =>
  fillHtml(html, {
    name: m.company_signature_sample_name(),
    email: "anna.weber@example.com",
    phone: "07223 4711-12",
    mobile: "0171 2345678",
    position: m.company_signature_sample_position(),
    department: m.company_signature_sample_department(),
  });

/** Saves; `apply` also writes the template for new mails into everybody's addresses. */
const useSaveTemplates = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const save = useCompanyChange(saveSignature);
  const put = async (templates: SignatureTemplates, apply = false) => {
    const { updated } = await save.mutateAsync({ ...templates, apply });
    if (apply) await queryClient.invalidateQueries({ queryKey: ["signature-details"] });
    return updated;
  };
  const submit = async (templates: SignatureTemplates, apply = false) => {
    try {
      const updated = await put(templates, apply);
      toast.show(apply ? m.company_signature_applied({ count: updated }) : m.company_saved());
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  return { put, submit, isPending: save.isPending };
};

export const CompanySignatureSection = () => {
  const { data: templates } = useQuery({
    queryKey: ["company", "signature"],
    queryFn: getSignature,
  });
  const several = templates && (templates.more.length > 0 || templates.reply !== null);
  return (
    <>
      <p className="m-0 text-[13px] text-muted">{m.company_signature_hint()}</p>
      {several ? <TemplateList templates={templates} /> : null}
      {templates && !several ? <SignatureEditor key={templates.id} templates={templates} /> : null}
    </>
  );
};

const fresh = (all: StoredSignature[], from?: StoredSignature): StoredSignature => ({
  id: crypto.randomUUID(),
  name: from ? freeSignatureName({ signatures: all, defaults: {} }, from.name) : "",
  html: from?.html ?? "",
  text: from?.text ?? "",
});

/** With one template, as simple as it is: its field and the buttons. */
const SignatureEditor = ({ templates }: { templates: SignatureTemplates }) => {
  const signature = useSignature(templates.html, m.company_signature_label());
  const { put, submit, isPending } = useSaveTemplates();
  const [added, setAdded] = useState<StoredSignature | null>(null);

  const save = async (apply: boolean) => {
    const finished = await signature.finish();
    if (finished) await submit({ ...templates, ...finished }, apply);
  };

  return (
    <div className="flex flex-col gap-4">
      <SignatureInput signature={signature} filled={withSample} />
      {added ? (
        <SignatureForm
          start={added}
          label={m.signatures_content()}
          filled={withSample}
          onSave={async (template) => {
            // What was changed above goes along: the list takes the field's place.
            const finished = await signature.finish();
            if (!finished) return false;
            // Nothing above: an empty template would take everybody's signature away.
            if (!finished.html.trim()) return put({ ...templates, ...template });
            return put({ ...templates, ...finished, more: [template] });
          }}
          onCancel={() => setAdded(null)}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <Button variant="primary" disabled={isPending} onClick={() => void save(false)}>
              {m.company_save()}
            </Button>
            <ConfirmButton
              label={m.company_signature_apply()}
              question={m.company_signature_apply_confirm()}
              disabled={isPending}
              onConfirm={() => void save(true)}
            />
            <Button variant="ghost" onClick={() => setAdded(fresh([]))}>
              {m.company_signature_add()}
            </Button>
          </div>
          <p className="m-0 text-[13px] text-muted">{m.company_signature_save_hint()}</p>
        </>
      )}
    </div>
  );
};

/** Which template is for new mails (the first one) and which for replies. */
const TemplateDefaults = ({
  templates,
  reply,
  disabled,
  onChange,
}: {
  templates: StoredSignature[];
  reply: string | null;
  disabled: boolean;
  onChange: (templates: StoredSignature[], reply: string | null) => void;
}) => {
  const choices = templates.map(({ id, name }) => ({ value: id, label: name }));
  return (
    <>
      <Field label={m.signatures_default_new()}>
        <Select
          value={templates[0]!.id}
          disabled={disabled}
          options={choices}
          onValueChange={(chosen) =>
            onChange(
              [
                ...templates.filter(({ id }) => id === chosen),
                ...templates.filter(({ id }) => id !== chosen),
              ],
              reply,
            )
          }
        />
      </Field>
      <Field label={m.signatures_default_reply()}>
        <Select
          value={reply ?? SAME_AS_NEW}
          disabled={disabled}
          options={[
            { value: SAME_AS_NEW, label: m.signatures_same() },
            { value: NO_SIGNATURE, label: m.signatures_none() },
            ...choices,
          ]}
          onValueChange={(chosen) => onChange(templates, chosen === SAME_AS_NEW ? null : chosen)}
        />
      </Field>
    </>
  );
};

const TemplateList = ({ templates }: { templates: SignatureTemplates }) => {
  const confirm = useConfirm();
  const { put, submit, isPending } = useSaveTemplates();
  const { more, reply, ...main } = templates;
  const all = [main, ...more].map((template) => ({
    ...template,
    name: template.name || m.company_signature(),
  }));
  /** The first one is for new mails. */
  const ordered = (list: StoredSignature[], answers = reply): SignatureTemplates => {
    const [first = main, ...others] = list;
    const known = answers === NO_SIGNATURE || list.some(({ id }) => id === answers);
    return { ...first, more: others, reply: known ? answers : null };
  };
  const remove = async (template: StoredSignature) => {
    const left = all.filter(({ id }) => id !== template.id);
    const next = template.id === main.id ? left[0] : undefined;
    const yes = await confirm({
      title: m.signatures_delete_confirm({ name: template.name }),
      text: next ? m.company_signature_delete_default({ name: next.name }) : undefined,
      action: m.common_delete(),
      destructive: true,
    });
    if (yes) await submit(ordered(left));
  };
  return (
    <div className="flex flex-col gap-4">
      <SignatureList
        label={m.company_signature_templates()}
        signatures={all}
        addLabel={m.company_signature_add()}
        fresh={(from) => fresh(all, from)}
        filled={withSample}
        onSave={(template) =>
          put(
            ordered(
              all.some(({ id }) => id === template.id)
                ? all.map((one) => (one.id === template.id ? template : one))
                : [...all, template],
            ),
          )
        }
        onDelete={all.length > 1 ? (template) => void remove(template) : undefined}
      />
      <TemplateDefaults
        templates={all}
        reply={reply}
        disabled={isPending}
        onChange={(list, answers) => void submit(ordered(list, answers))}
      />
      <p className="m-0 text-[13px] text-muted">{m.company_signature_unapplied()}</p>
      <ConfirmButton
        label={m.company_signature_apply_all()}
        question={m.company_signature_apply_confirm()}
        disabled={isPending}
        onConfirm={() => void submit(ordered(all), true)}
      />
    </div>
  );
};
