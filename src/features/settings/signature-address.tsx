/** Die Signatur einer Adresse in den Einstellungen: ihr Feld, ihre Standards und das Speichern. */
import { type RefObject, useEffect, useRef, useState } from "react";
import { usePersonalAccountId, useSave } from "@/account/queries";
import { useClient } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { updateIdentity } from "@/jmap/settings";
import type { EmailAddress, Identity } from "@/jmap/types";
import { defaultsOf, NO_SIGNATURE, SAME_AS_NEW, type SignatureBook } from "@/lib/signature-book";
import {
  type CompanySignatures,
  companyOptions,
  type SignatureOption,
  senderSignatures,
  signatureOf,
} from "@/mail-core/signature/choice";
import { SignatureInput } from "@/mail-core/signature/signature-input";
import { type SignatureInputState, useSignature } from "@/mail-core/signature/use-signature";
import { useChangeSignatureBook } from "@/mail-core/signature/use-signatures";
import { m } from "@/paraglide/messages";
import { chooseDefaults, hasChoices } from "./signature-choices";
import { NewDefault, ReplyDefault } from "./signature-defaults";

export type CardProps = { identity: Identity; book: SignatureBook; company: CompanySignatures };

/** Was an der Adresse gilt und was die Person gerade anderes gewählt hat. */
const useDefaults = ({ identity, book, company }: CardProps) => {
  const current = senderSignatures(identity, identity.email, book, company);
  const [newId, setNewId] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const saved = defaultsOf(book, identity.email).reply ?? company.reply;
  const choices = hasChoices(current, saved);
  const known = (id: string | null) =>
    id !== null && (id === NO_SIGNATURE || current.options.some((option) => option.id === id));
  const picked = known(newId) ? newId! : current.newId;
  const option = current.options.find(({ id }) => id === picked);
  return {
    current,
    choices,
    picked,
    /** Ob das Feld der Adresse gilt, wie bei jedem mit nur einer Signatur. */
    written: !choices || option?.kind === "address",
    /** Auch wenn gerade eine andere gewählt ist: Ihr Feld behält, was darin geändert ist. */
    address: !choices || current.options.some(({ kind }) => kind === "address"),
    option: option ?? null,
    setNewId,
    reply,
    replyShown:
      known(reply) || reply === SAME_AS_NEW ? reply! : known(saved) ? saved! : SAME_AS_NEW,
    setReply,
  };
};

/** Eine Vorlage der Firma mit dem Absendernamen, der gerade mit gespeichert wird. */
const named = (option: SignatureOption | null, { identity, company }: CardProps, name: string) =>
  option?.kind === "company"
    ? (companyOptions(company, { ...identity, name }).find(({ id }) => id === option.id) ?? option)
    : option;

/** Das Feld der Adresse. Ein eigenes Element: Es ist weg, sobald eine andere gespeichert ist. */
const AddressSignature = ({
  identity,
  finish,
}: {
  identity: Identity;
  finish: RefObject<SignatureInputState["finish"] | null>;
}) => {
  const signature = useSignature(
    signatureOf(identity),
    `${m.settings_signature()} ${identity.email}`,
  );
  finish.current = signature.finish;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] text-muted">{m.settings_signature()}</span>
      <SignatureInput signature={signature} />
    </div>
  );
};

type Defaults = ReturnType<typeof useDefaults>;
type Finish = SignatureInputState["finish"];

/** Die Adresse mit ihren Signaturen speichern; null, solange an der Signatur noch etwas fehlt. */
export const useAddressSignature = (props: CardProps) => {
  const { identity, book } = props;
  const client = useClient();
  const accountId = usePersonalAccountId();
  const changeBook = useChangeSignatureBook();
  const defaults = useDefaults(props);
  const finish = useRef<Finish>(null);
  const save = useSave(
    async ({ name, replyTo }: { name: string; replyTo: EmailAddress[] | null }) => {
      const finished = defaults.address ? await finish.current!() : { html: "", text: "" };
      if (!finished) return null;
      const { change, signature, kept } = chooseDefaults({
        identity,
        current: defaults.current,
        picked: defaults.written ? "written" : named(defaults.option, props, name),
        content: finished,
        reply: defaults.reply,
      });
      // Zuerst die Datei: Bricht es ab, steht die bisherige noch an der Adresse. Wer nur eine
      // Signatur hat, bekommt keine Datei.
      if (change(book) !== book) await changeBook.mutateAsync(change);
      await updateIdentity(client, accountId!, identity.id, { name, replyTo, ...signature });
      return { kept };
    },
    [[accountId, "identities"]],
  );
  return { defaults, finish, save };
};

/** Bis jemand danach fragt, steht bei nur einer Signatur statt der Auswahl nur ein Knopf. */
const ReplyChoice = ({ defaults }: { defaults: Defaults }) => {
  const [asked, setAsked] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Der Knopf ist weg, und mit ihm der Fokus.
    if (asked) field.current?.querySelector("button")?.focus();
  }, [asked]);
  if (!asked && !defaults.choices)
    return (
      <Button variant="ghost" className="-ml-3.5 self-start" onClick={() => setAsked(true)}>
        {m.signatures_reply_other()}
      </Button>
    );
  return (
    <div ref={field}>
      <ReplyDefault
        options={defaults.current.options}
        value={defaults.replyShown}
        onChange={defaults.setReply}
      />
    </div>
  );
};

export const AddressSignatures = ({
  identity,
  defaults,
  finish,
}: {
  identity: Identity;
  defaults: Defaults;
  finish: RefObject<Finish | null>;
}) => (
  <>
    {defaults.choices ? (
      <NewDefault
        options={defaults.current.options}
        value={defaults.picked}
        onChange={defaults.setNewId}
        hint={defaults.option?.kind === "own" ? m.signatures_edit_below() : undefined}
      />
    ) : null}
    {defaults.address ? (
      <div hidden={!defaults.written}>
        <AddressSignature identity={identity} finish={finish} />
      </div>
    ) : null}
    <ReplyChoice defaults={defaults} />
  </>
);
