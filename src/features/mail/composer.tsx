/** Writing a mail: sender, recipients, subject, formatted text, attachments. */
import { EditorContent } from "@tiptap/react";
import { ChevronLeft, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { usePrincipals } from "@/directory/queries";
import { AttachFromDocuments } from "@/features/documents/document-actions";
import { sameAddress } from "@/lib/addresses";
import { cn } from "@/lib/cn";
import { EditorToolbar } from "@/mail-core/editor-toolbar";
import { InsertImageButton } from "@/mail-core/insert-image";
import { m } from "@/paraglide/messages";
import { SnippetMenu } from "../snippets/snippet-menu";
import { ComposerActions, type LinkChoice } from "./composer-actions";
import { AttachmentList, ComposerFields } from "./composer-fields";
import { onComposerKey } from "./composer-keys";
import { ForgottenAttachment } from "./forgotten-attachment";
import { LegalFooterPreview } from "./legal-footer-preview";
import { ReadersNote } from "./readers";
import { senderOptions } from "./sender-options";
import { SignatureMenu } from "./signature-menu";
import { useAnswering } from "./use-answering";
import { type ComposerProps, type Composing, useComposer } from "./use-composer";
import { useTextInView } from "./use-text-in-view";

/** What a new mail starts with from outside: a contact, a mailto: link, a share. */
export type ComposePrefill = {
  to?: string;
  cc?: string;
  subject?: string;
  body?: string;
  /** Nur bei etwas Geteiltem, dann auch leer. */
  files?: File[];
};

type View = { c: Composing; mode: ComposerProps["mode"] };

/** The subject as the title, with "Zurück" on a phone and "Schließen" on a desktop. */
const ComposerHeader = ({ c, mode }: View) => (
  <div className="flex items-center gap-2">
    <Button
      variant="ghost"
      size="icon"
      aria-label={m.mail_back()}
      className="md:hidden"
      onClick={() => c.draft.close()}
    >
      <ChevronLeft size={20} />
    </Button>
    <h2 className="m-0 flex-1 truncate text-[18px] font-semibold">
      {c.state.subject || (mode === "new" ? m.mail_compose() : m.mail_no_subject())}
    </h2>
    <Button
      variant="ghost"
      size="icon"
      aria-label={m.common_close()}
      className="hidden md:inline-flex"
      onClick={() => c.draft.close()}
    >
      <X size={16} />
    </Button>
  </div>
);

/** Whom one can send as, with what each address is (alias, shared mailbox, other mailbox). */
const useSenders = ({ sender, login, viaGroup }: Composing) => {
  const { data: principals = [] } = usePrincipals();
  const groups = principals.flatMap(({ type, email }) =>
    type === "group" && email
      ? [{ email, sendsAs: viaGroup.find((via) => sameAddress(via.email, email))?.name }]
      : [],
  );
  return senderOptions(sender.identities, {
    login,
    groups,
    shared:
      sender.sendAccountId !== sender.own?.id
        ? { mailbox: sender.account?.name ?? "", person: sender.myName }
        : null,
    texts: {
      own: m.mail_from_own(),
      other: m.mail_from_other(),
      alias: m.mail_from_alias(),
      group: m.mail_from_group(),
      appearsAs: (name) => m.mail_from_appears_as({ name }),
    },
  });
};

/** The addresses and the subject. */
const ComposerAddresses = ({ c, mode }: View) => {
  const { state } = c;
  const senders = useSenders(c);
  return (
    <ComposerFields
      senders={senders}
      identityId={state.identityId}
      onIdentity={c.pickIdentity}
      to={state.to}
      onTo={state.setTo}
      cc={state.cc}
      onCc={state.setCc}
      bcc={state.bcc}
      onBcc={state.setBcc}
      showCopies={state.showCopies}
      onShowCopies={() => state.setShowCopies(true)}
      replyTo={state.replyTo}
      onReplyTo={state.setReplyTo}
      showReplyTo={state.showReplyTo}
      onShowReplyTo={() => state.setShowReplyTo(true)}
      subject={state.subject}
      onSubject={state.setSubject}
      subjectField={state.subjectField}
      suggestions={c.suggestions}
      autoFocusTo={mode === "new" || mode === "forward" || c.asEml}
    />
  );
};

/** The text with its toolbar and the Pflichtangaben below it. */
const ComposerText = ({ c }: { c: Composing }) => {
  const { editor, state } = c;
  return (
    <>
      {editor ? (
        <EditorToolbar
          editor={editor}
          // Am Handy eine Reihe, die zur Seite scrollt und stehen bleibt: Umbrochen nähme sie dem Text
          // neben der Tastatur die Höhe. Solange rechts etwas folgt, blendet sie dort aus.
          className={cn(
            "shrink-0 max-md:sticky max-md:top-0 max-md:z-10 max-md:flex-nowrap max-md:overflow-x-auto max-md:scroll-px-10 max-md:bg-bg",
            "max-md:after:pointer-events-none max-md:after:sticky max-md:after:-right-2 max-md:after:h-8 max-md:after:w-10 max-md:after:shrink-0 max-md:after:bg-linear-to-l max-md:after:from-bg max-md:after:to-transparent",
            // Die Knöpfe stehen in dem Streifen, den `scroll-pt-14` frei hält; ohne Ausgleich
            // verschöbe jeder Fokus auf einen von ihnen den Text.
            "max-md:[&_button]:-scroll-mt-14",
          )}
          extra={
            <>
              <InsertImageButton onFiles={(files) => void c.pics.insert(files)} />
              <SnippetMenu
                editor={editor}
                accountId={c.sender.sendAccountId}
                recipient={state.to[0]}
                sender={c.sender.myName}
              />
              <SignatureMenu
                identity={c.identity}
                signatures={c.signatures}
                current={c.signature.current}
                onChoose={(option) => void c.signature.choose(option)}
                onClosed={() => editor.commands.focus()}
              />
            </>
          }
        />
      ) : null}
      <EditorContent
        editor={editor}
        className="editor-content min-h-[120px] flex-[1_0_auto] md:min-h-[160px] md:flex-1 md:overflow-y-auto"
      />
      <LegalFooterPreview footer={c.legalFooter} />
    </>
  );
};

/** Recipients without a key: what the bar offers until it is chosen how they get the mail (#402). */
const useLinkChoiceProps = ({ pgp, files }: Composing): LinkChoice | null => {
  const toast = useToast();
  if (!pgp.linkChoice.missing.length) return null;
  /** Looks for the keys still missing; the line says what is left. */
  const find = async () => {
    try {
      const { none } = await pgp.linkChoice.find();
      if (none.length) toast.show(m.secure_find_key_none({ names: none.join(", ") }));
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  return {
    missing: pgp.linkChoice.missing,
    finding: pgp.linkChoice.finding,
    onFind: () => void find(),
    onLink: pgp.linkChoice.chooseLink,
    onPlain: () => void files.switchEncrypt(false),
  };
};

/** Sending, saving, attaching and the options of the mail. */
const ComposerFooter = ({ c }: { c: Composing }) => {
  const { state, pgp, files } = c;
  const linkChoice = useLinkChoiceProps(c);
  return (
    <ComposerActions
      sending={state.sending}
      onSendLater={(at) => void c.send(at)}
      canSend={state.uploading === 0 && Boolean(c.identity && c.drafts && c.sent)}
      savedAt={state.savedAt}
      onAttach={(picked) => void files.upload(picked)}
      attachMore={
        <AttachFromDocuments
          accountId={c.sender.sendAccountId}
          inBrowser={state.encrypt}
          onFile={(file) => void files.upload([file])}
          onAttached={(attachment) => state.setAttachments((current) => [...current, attachment])}
          onBusy={(change) => state.setUploading((n) => n + change)}
        />
      }
      onSaveDraft={() => void c.draft.store()}
      receipt={state.receipt}
      onReceipt={state.setReceipt}
      delivery={state.delivery}
      onDelivery={state.setDelivery}
      followUp={state.followUp}
      onFollowUp={state.setFollowUp}
      encrypt={state.encrypt}
      onEncrypt={(on) => void files.switchEncrypt(on)}
      encryptBlocked={pgp.reason}
      encryptNote={pgp.note}
      linkChoice={linkChoice}
      sign={state.sign}
      onSign={state.setSign}
      signWith={pgp.signWith}
      linkDays={pgp.viaLink.length ? pgp.linkDays : null}
      onLinkDays={pgp.setLinkDays}
      onDiscard={() => void c.draft.discard()}
    />
  );
};

export const Composer = (props: ComposerProps) => {
  const c = useComposer(props);
  const { forgotten, setForgotten } = c.state;
  const frame = useRef<HTMLDivElement>(null);
  const above = useRef<HTMLDivElement>(null);
  useTextInView(frame, above, c.editor);
  const answered = useAnswering(props, c.source, c.draft.discard);
  return (
    <form
      aria-label={m.mail_compose()}
      data-own-focus
      // Takes the focus when a draft opens on a phone (composer-fill.ts).
      tabIndex={-1}
      onSubmit={(event) => {
        event.preventDefault();
        void c.send();
      }}
      onKeyDown={onComposerKey}
      className="flex h-full min-h-0 flex-col gap-2.5 outline-none px-3 pt-2 pb-3 md:px-[18px] md:pt-3.5 md:pb-4"
    >
      <ComposerHeader c={c} mode={props.mode} />
      {answered ? <ReadersNote accountId={props.accountId} email={answered} /> : null}
      {/* Clipped so the text never spills over the footer. Am Handy scrollt alles darin gemeinsam, sonst
          bliebe neben der Tastatur kein Platz für den Text (#849); ab `md` scrollt der Text für sich, der
          Rahmen nur, wenn das Fenster für die Mindesthöhe des Texts zu niedrig ist. Die Anhänge stehen
          darunter fest, sonst lägen sie hinter dem ganzen Zitat. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border shadow-sm">
        <div
          ref={frame}
          className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto max-md:scroll-pt-14"
        >
          <div ref={above} className="shrink-0">
            <ComposerAddresses c={c} mode={props.mode} />
          </div>
          <ComposerText c={c} />
        </div>
        <AttachmentList
          attachments={c.state.attachments}
          uploading={c.state.uploading}
          onRemove={(file) =>
            c.state.setAttachments((current) => current.filter((a) => a !== file))
          }
        />
      </div>
      <ComposerFooter c={c} />
      {c.pgp.dialog}
      {c.external.dialog}
      <ForgottenAttachment
        word={forgotten?.word ?? null}
        onAttach={(files) => void c.files.upload(files)}
        onSendAnyway={() => {
          const later = forgotten?.later;
          setForgotten(null);
          void c.send(later, true);
        }}
        onClose={() => setForgotten(null)}
      />
    </form>
  );
};
