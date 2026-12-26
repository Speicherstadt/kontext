/** „Weitere Signaturen“: die der Person, neben der, die an einer Adresse steht. */
import { usePersonalAccountId, useSave } from "@/account/queries";
import { useClient } from "@/auth/auth";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { updateIdentity } from "@/jmap/settings";
import type { Identity } from "@/jmap/types";
import {
  freeSignatureName,
  removeSignature,
  type SignatureBook,
  type StoredSignature,
  withSignature,
} from "@/lib/signature-book";
import { type CompanySignatures, senderSignatures } from "@/mail-core/signature/choice";
import { SignatureList } from "@/mail-core/signature/signature-list";
import { signatureError, useChangeSignatureBook } from "@/mail-core/signature/use-signatures";
import { m } from "@/paraglide/messages";
import { contentOf, defaultFor, usedBy } from "./signature-choices";

type Props = {
  identities: Identity[];
  book: SignatureBook;
  company: CompanySignatures;
  /** Warum die Signaturen nicht zu lesen sind. */
  error: Error | null;
  onRetry: () => void;
};

export const MoreSignatures = ({ identities, book, company, error, onRetry }: Props) => {
  const client = useClient();
  const toast = useToast();
  const confirm = useConfirm();
  const accountId = usePersonalAccountId();
  const changeBook = useChangeSignatureBook();
  /** Wo sie Standard ist, steht ihr Text in der Identität und ändert sich mit. */
  const change = useSave(
    async ({
      id,
      edit,
      content,
    }: {
      id: string;
      edit: (book: SignatureBook) => SignatureBook;
      content: { html: string; text: string };
    }) => {
      const using = usedBy(identities, id, book, company);
      await changeBook.mutateAsync(edit);
      for (const identity of using)
        await updateIdentity(client, accountId!, identity.id, contentOf(content));
    },
    [[accountId, "identities"]],
  );

  const save = (signature: StoredSignature) =>
    change.mutateAsync({
      id: signature.id,
      edit: (current) => withSignature(current, signature),
      content: signature,
    });

  const remove = async ({ id, name }: StoredSignature) => {
    const addresses = defaultFor(identities, id, book, company);
    const yes = await confirm({
      title: m.signatures_delete_confirm({ name }),
      text: addresses.length
        ? m.signatures_delete_used({ addresses: addresses.join(", ") })
        : undefined,
      action: m.common_delete(),
      destructive: true,
    });
    if (!yes) return;
    try {
      await change.mutateAsync({
        id,
        edit: (current) => removeSignature(current, id),
        content: { html: "", text: "" },
      });
      toast.show(m.signatures_deleted());
    } catch (failed) {
      toast.show(signatureError(failed), "error");
    }
  };

  const fresh = (from?: StoredSignature): StoredSignature => ({
    id: crypto.randomUUID(),
    name: from ? freeSignatureName(book, from.name) : "",
    html: from?.html ?? "",
    text: from?.text ?? "",
  });

  const copyable = identities
    .flatMap((identity) => senderSignatures(identity, identity.email, book, company).options)
    .find(({ kind, html }) => kind === "address" && html);

  return (
    <SettingsCard title={m.signatures_more()} description={m.signatures_more_hint()}>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="m-0 text-[14px]">{signatureError(error)}</p>
          <Button onClick={onRetry}>{m.start_retry()}</Button>
        </div>
      ) : (
        <SignatureList
          label={m.signatures_more()}
          signatures={book.signatures}
          note={({ id }) => {
            const addresses = defaultFor(identities, id, book, company);
            return addresses.length
              ? m.signatures_default_of({ addresses: addresses.join(", ") })
              : "";
          }}
          addLabel={m.signatures_new()}
          copyable={copyable}
          fresh={fresh}
          onSave={save}
          onDelete={(signature) => void remove(signature)}
        />
      )}
    </SettingsCard>
  );
};
