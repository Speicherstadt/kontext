/** Sender name, default „Antwort an“ and signature per address the user sends from (own address, info@, …). */
import { type FormEvent, useState } from "react";
import { usePersonalIdentities } from "@/account/queries";
import { useSession } from "@/auth/session";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { Identity } from "@/jmap/types";
import { formatAddressInput, parseAddresses } from "@/lib/addresses";
import { EMPTY_BOOK } from "@/lib/signature-book";
import { NO_COMPANY } from "@/mail-core/signature/choice";
import {
  isSettled,
  signatureError,
  useCompanySignatures,
  useSignatureBook,
} from "@/mail-core/signature/use-signatures";
import { m } from "@/paraglide/messages";
import { MoreSignatures } from "./more-signatures";
import { AddressSignatures, type CardProps, useAddressSignature } from "./signature-address";

export const SignatureSection = () => {
  const { data: identities = [], isPending } = usePersonalIdentities();
  const { data: session } = useSession();
  const book = useSignatureBook();
  const company = useCompanySignatures();
  // Erst mit den weiteren Signaturen steht fest, was eine Adresse zeigt.
  if (isPending || !isSettled(book) || !isSettled(company))
    return <p className="text-[14px] text-muted">{m.common_loading()}</p>;
  // The own address first, then shared ones like info@.
  const own = (identity: Identity) =>
    identity.email.toLowerCase() === session?.username.toLowerCase();
  const sorted = [...identities].sort(
    (a, b) => Number(own(b)) - Number(own(a)) || a.email.localeCompare(b.email),
  );
  return (
    <>
      {sorted.map((identity) => (
        <IdentityCard
          key={identity.id}
          identity={identity}
          book={book.data ?? EMPTY_BOOK}
          company={company.data ?? NO_COMPANY}
        />
      ))}
      <MoreSignatures
        identities={sorted}
        book={book.data ?? EMPTY_BOOK}
        company={company.data ?? NO_COMPANY}
        error={book.data ? null : book.error}
        onRetry={() => void book.refetch()}
      />
    </>
  );
};

const IdentityCard = (props: CardProps) => {
  const { identity } = props;
  const toast = useToast();
  const [name, setName] = useState(identity.name);
  const [replyTo, setReplyTo] = useState(formatAddressInput(identity.replyTo ?? []));
  const { defaults, finish, save } = useAddressSignature(props);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const answers = parseAddresses(replyTo);
    if (answers.invalid.length) {
      toast.show(m.settings_reply_to_invalid({ addresses: answers.invalid.join(", ") }), "error");
      return;
    }
    try {
      const saved = await save.mutateAsync({
        name: name.trim(),
        replyTo: answers.addresses.length ? answers.addresses : null,
      });
      if (saved)
        toast.show([m.settings_saved(), ...(saved.kept ? [m.signatures_kept()] : [])].join(". "));
    } catch (error) {
      toast.show(signatureError(error), "error");
    }
  };

  return (
    <SettingsCard title={identity.email}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label>
          {m.settings_sender_name()}
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Label>
        <Field label={m.settings_reply_to()} hint={m.settings_reply_to_hint()}>
          <Input
            type="text"
            inputMode="email"
            value={replyTo}
            onChange={(e) => setReplyTo(e.target.value)}
            placeholder={identity.email}
          />
        </Field>
        <AddressSignatures identity={identity} defaults={defaults} finish={finish} />
        <Button type="submit" variant="primary" className="self-start" disabled={save.isPending}>
          {m.contacts_save()}
        </Button>
      </form>
    </SettingsCard>
  );
};
