/** One signature for the whole company, written into every sender address on request. */
import { useQuery } from "@tanstack/react-query";
import { getSignature, type SignatureTemplate, saveSignature } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { SignatureInput } from "@/mail-core/signature/signature-input";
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

export const CompanySignatureSection = () => {
  const { data: template } = useQuery({
    queryKey: ["company", "signature"],
    queryFn: getSignature,
  });
  return (
    <>
      <p className="m-0 text-[13px] text-muted">{m.company_signature_hint()}</p>
      {template ? <SignatureEditor template={template} /> : null}
    </>
  );
};

const SignatureEditor = ({ template }: { template: SignatureTemplate }) => {
  const toast = useToast();
  const signature = useSignature(template.html, m.company_signature_label());
  const save = useCompanyChange(saveSignature);

  const submit = async (apply: boolean) => {
    const finished = await signature.finish();
    if (!finished) return;
    try {
      const { updated } = await save.mutateAsync({ ...finished, apply });
      toast.show(apply ? m.company_signature_applied({ count: updated }) : m.company_saved());
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SignatureInput signature={signature} filled={withSample} />
      <div className="flex flex-wrap items-start gap-2">
        <Button variant="primary" disabled={save.isPending} onClick={() => void submit(false)}>
          {m.company_save()}
        </Button>
        <ConfirmButton
          label={m.company_signature_apply()}
          question={m.company_signature_apply_confirm()}
          disabled={save.isPending}
          onConfirm={() => void submit(true)}
        />
      </div>
    </div>
  );
};
