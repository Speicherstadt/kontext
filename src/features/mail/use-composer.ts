/** Everything the form for writing a mail needs, put together from the composer's hooks. */
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useClient } from "@/auth/auth";
import { isAccountGone, useSession } from "@/auth/session";
import { useToast } from "@/components/ui/toast";
import { useMediaQuery } from "@/components/use-media-query";
import { useAddressSuggestions } from "@/contacts-core/use-suggestions";
import { usePrincipals } from "@/directory/queries";
import { useEncryptedByStalwart } from "@/features/pgp/raw-mail";
import type { Identity, Mailbox } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import type { ComposeMode } from "@/lib/compose";
import { findRole } from "@/lib/mailboxes";
import type { SendRoute } from "@/lib/send-route";
import { useExternalQuestion } from "@/mail-core/external-question";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { useReplyAddresses } from "@/mail-core/reply-addresses";
import { useUndoSeconds } from "@/mail-core/send-settings";
import type { Signatures } from "@/mail-core/signature/choice";
import { useSignatures } from "@/mail-core/signature/use-signatures";
import { useSendAccount } from "@/mail-core/use-send-account";
import { useSendRoute } from "@/mail-core/use-send-route";
import { m } from "@/paraglide/messages";
import { useLegalFooter } from "../company/legal-footer";
import { useAutocryptHeader } from "../pgp/autocrypt";
import type { ComposePrefill } from "./composer";
import { useComposerDraft } from "./composer-draft";
import { useComposerEditor } from "./composer-editor";
import {
  type OutgoingInput,
  outgoingMail,
  useComposerFiles,
  useOutgoing,
  useSharedFiles,
} from "./composer-files";
import { useComposerFill } from "./composer-fill";
import { useComposerImages } from "./composer-images";
import { sendWith } from "./composer-send";
import { useSignatureSwitch } from "./composer-signature";
import { type ComposerState, switchSender, useComposerState } from "./composer-state";
import { useEmptyQuestion } from "./empty-question";
import { useInlineImageUrls } from "./inline-image-urls";
import { useEmail } from "./queries";
import { useRemoteImages } from "./remote-images";
import { useTakeBack } from "./take-back";
import { useEmlForward } from "./use-eml-forward";
import { useEncryptedSend } from "./use-encrypted-send";
import { useHeldFiles } from "./use-held-files";
import { useSenderAfterMove } from "./use-sender-after-move";

export type ComposerProps = {
  accountId: string;
  mode: ComposeMode;
  sourceEmailId?: string;
  /** "Als Anhang weiterleiten" of several picked mails; else the source mail alone. */
  forwardIds?: string[];
  prefill?: ComposePrefill;
};

/** No original (a new mail): nothing whose pictures from the internet could be allowed. */
const NO_MAIL = { id: "", from: null, authenticationResults: null };

/** The mail the form starts from: the original to answer or forward, or the mails to forward as files. */
const useOriginal = ({ accountId, mode, sourceEmailId, forwardIds }: ComposerProps) => {
  // A mail forwarded as a file needs only its blob, not its content.
  const asEml = mode === "forwardEml";
  const source = useEmail(accountId, asEml ? undefined : sourceEmailId);
  const eml = useEmlForward(
    accountId,
    asEml ? (forwardIds ?? (sourceEmailId ? [sourceEmailId] : [])) : [],
  );
  // The pictures of a draft or of the original, to show them before the text goes into the editor.
  const originalImages = useInlineImageUrls(
    accountId,
    mode === "new" || asEml ? undefined : (source.data ?? undefined),
  );
  // Pictures from the internet stay in a quote only if the original showed them (remote-images.ts).
  const { allowRemote: originalRemote } = useRemoteImages(source.data ?? NO_MAIL);
  // Encrypted only by Stalwart, to keep it encrypted on the server: the answer starts as a normal mail.
  const serverEncrypted = useEncryptedByStalwart(accountId, asEml ? undefined : source.data);
  return { asEml, source: source.data, eml, originalImages, originalRemote, serverEncrypted };
};

const pickIdentityWith =
  (
    state: ComposerState,
    identities: Identity[],
    switchSignature: ReturnType<typeof useSignatureSwitch>["follow"],
  ) =>
  (id: string) => {
    const byId = (wanted: string) => identities.find((identity) => identity.id === wanted);
    const next = byId(id);
    if (!next) return;
    switchSender(state, byId(state.identityId), next);
    void switchSignature(next);
  };

/** The form with its editor, its pictures and its files. */
const useForm = (props: ComposerProps, sendAccountId: string) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const state = useComposerState(props.mode, props.sourceEmailId, props.accountId);
  const held = useHeldFiles(client, sendAccountId);
  // Pictures pasted or dropped into the text; set once the hook below has the editor.
  const insertPictures = useRef<(files: File[]) => void>(() => {});
  // Set once the sender is known (useComposer).
  const signatureRestored = useRef<() => void>(() => {});
  const editor = useComposerEditor(state, insertPictures, signatureRestored);
  const pics = useComposerImages({
    place: (file, alongside) => files.place(file, alongside),
    editor,
    onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
    onBusy: (by) => state.setUploading((n) => n + by),
  });
  insertPictures.current = (pictures) => void pics.insert(pictures);
  const files = useComposerFiles({
    state,
    pics,
    held,
    client,
    queryClient,
    onError: (message) => toast.show(message, "error"),
  });
  return { client, queryClient, toast, state, held, editor, pics, files, signatureRestored };
};

type Sender = ReturnType<typeof useSendAccount>;
type Form = ReturnType<typeof useForm>;

/** Fills the form once from the original and the sender (composer-fill.ts). */
const useFillFrom = (
  props: ComposerProps,
  sender: Sender,
  original: ReturnType<typeof useOriginal>,
  form: Form,
  signatures: Signatures,
  username: string | undefined,
) => {
  const { identities } = sender;
  const ownAddresses = useOwnAddresses().of(props.accountId);
  const reply = useReplyAddresses();
  const finger = useMediaQuery("(pointer: coarse)");
  useComposerFill({
    ...original,
    state: form.state,
    editor: form.editor,
    mode: props.mode,
    accountId: props.accountId,
    sourceEmailId: props.sourceEmailId,
    prefill: props.prefill,
    identities,
    signatures,
    sendersReady: sender.sendersReady,
    sendAccountId: sender.sendAccountId,
    account: sender.account,
    username,
    myAddresses: reply.of(props.accountId, original.source),
    ownAddresses,
    addressesReady: reply.ready(props.accountId),
    held: form.held,
    pics: form.pics,
    finger,
    onClosedForward: () => form.toast.show(m.mail_forward_encrypted_closed()),
  });
};

type SendBase = {
  form: Form;
  route: SendRoute;
  identity: Identity | undefined;
  signatures: Signatures;
  drafts: Mailbox | undefined;
  sent: Mailbox | undefined;
  outgoing: OutgoingInput;
  draft: ReturnType<typeof useComposerDraft>;
  ownId: string | undefined;
};

/** A shared mailbox's address, going out through the own account (lib/send-route.ts). */
const useGroupViaOwn = (route: SendRoute, ownId: string | undefined) => {
  const { data: principals = [] } = usePrincipals();
  const email = route.identity?.email;
  return (
    route.accountId === ownId &&
    !!email &&
    principals.some((p) => p.type === "group" && !!p.email && sameAddress(p.email, email))
  );
};

/** Sending: with the Pflichtangaben, encrypted or signed, "Rückgängig", the question about outside. */
const useSending = (
  props: ComposerProps,
  { form, route, identity, signatures, drafts, sent, outgoing, draft, ownId }: SendBase,
) => {
  const { state, editor, files, held } = form;
  const pgp = useEncryptedSend(
    identity?.email,
    [...state.to, ...state.cc, ...state.bcc].map((a) => a.email),
    held.blobOf,
  );
  const legalFooter = useLegalFooter();
  const external = useExternalQuestion("mail");
  const askEmpty = useEmptyQuestion(state.subjectField, editor);
  const groupViaOwn = useGroupViaOwn(route, ownId);
  const send = sendWith({
    ...props,
    state,
    client: form.client,
    queryClient: form.queryClient,
    toast: form.toast,
    sendAccountId: route.accountId,
    groupViaOwn,
    copyTo: route.copyTo,
    identity,
    signatures: signatures.known,
    drafts,
    sent,
    html: () => editor?.getHTML() ?? "",
    outgoing: useOutgoing(outgoing),
    released: files.released,
    legalFooter,
    pgp,
    external,
    askEmpty,
    undoSeconds: useUndoSeconds(),
    takeBack: useTakeBack(),
    markSaved: draft.markSaved,
    leave: draft.leave,
  });
  return { pgp, legalFooter, external, send };
};

export const useComposer = (props: ComposerProps) => {
  const { data: session } = useSession();
  const sender = useSendAccount(props.accountId, true);
  const { sendAccountId, identities } = sender;
  const original = useOriginal(props);
  const form = useForm(props, sendAccountId);
  const signatures = useSignatures(identities, session?.username ?? "");
  useFillFrom(props, sender, original, form, signatures, session?.username);
  const { state, editor, pics, files } = form;
  // The sender picked; it may go out through a shared mailbox (lib/send-route.ts).
  const identity = identities.find((i) => i.id === state.identityId);
  const { route, viaGroup } = useSendRoute(sender, identity);
  const signature = useSignatureSwitch({ ...form, signatures });
  const switchSignature = signature.follow;
  form.signatureRestored.current = () => {
    if (identity) void switchSignature(identity);
  };
  useSenderAfterMove({
    state,
    isGone: (accountId) => isAccountGone(session, accountId),
    accountId: route.accountId,
    identities,
    username: session?.username ?? "",
    switchSignature,
  });
  const drafts = findRole(route.mailboxes, "drafts");
  const sent = findRole(route.mailboxes, "sent");
  const autocrypt = useAutocryptHeader(identity?.email);
  const suggestions = useAddressSuggestions();
  const outgoing = {
    state,
    editor,
    pics,
    sendAccountId: route.accountId,
    ownId: sender.own?.id,
    identity: route.identity,
    myName: sender.myName,
    autocrypt,
  };
  const draft = useComposerDraft({
    ...form,
    mode: props.mode,
    shared: Boolean(props.prefill?.files),
    identity,
    drafts,
    draftMail: () => files.released(outgoingMail(outgoing, { draft: true })),
  });
  const sending = useSending(props, {
    form,
    route,
    identity,
    signatures,
    drafts,
    sent,
    outgoing,
    draft,
    ownId: sender.own?.id,
  });
  useSharedFiles(state, props.prefill, sendAccountId, files.upload);
  const pickIdentity = pickIdentityWith(state, identities, switchSignature);
  const { asEml, source } = original;
  return {
    ...form,
    ...sending,
    sender,
    viaGroup,
    identity,
    drafts,
    sent,
    draft,
    pickIdentity,
    signatures,
    signature,
    source,
    asEml,
    suggestions,
    login: session?.username ?? "",
  };
};

export type Composing = ReturnType<typeof useComposer>;
