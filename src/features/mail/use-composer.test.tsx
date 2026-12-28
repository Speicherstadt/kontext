import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail, Identity } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import type { MailAccount } from "@/lib/mail-accounts";
import { replyTarget } from "@/lib/reply-target";
import { useReplyAddresses } from "@/mail-core/reply-addresses";
import { useComposer } from "./use-composer";

const JONAS = "jonas@weber-haustechnik.test";
const INFO = "info@weber-haustechnik.test";
const PETRA = "petra@keller-elektro.test";
const GMAIL = "jonas.weber@gmail.test";

/**
 * Jonas' persönliches Postfach und info@. Stalwart führt info@ auch unter den Identitäten der
 * Person (crates/common/src/cache/principals.rs, `build_account_info`). `useReplyAddresses` bleibt
 * echt; alles um das Formular herum, was nichts mit „ich“ zu tun hat, ist ersetzt.
 */
const stub = vi.hoisted(() => ({
  source: undefined as unknown,
  sending: [] as unknown[],
  external: [] as { email: string }[],
  listed: true,
  accounts: [] as unknown[],
  identities: {} as Record<string, () => Promise<unknown[]>>,
  editor: {
    isDestroyed: false,
    isEmpty: true,
    commands: { setContent: () => {}, focus: () => {}, setTextSelection: () => {} },
  },
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({
  useSession: () => ({ data: { username: "jonas@weber-haustechnik.test" } }),
  isAccountGone: () => false,
}));
vi.mock("@/mail-core/accounts", () => ({
  useMailAccounts: () => stub.accounts,
  useMailboxes: () => ({ data: [{ id: "sent", role: "sent" }], isPending: false }),
  useIdentities: () => ({ data: stub.sending }),
  useMailAccountState: () => ({ accounts: stub.accounts, ready: stub.listed }),
  identitiesQuery: (_client: unknown, accountId: string) => ({
    queryKey: [accountId, "identities"],
    queryFn: stub.identities[accountId] ?? (async () => []),
  }),
}));
vi.mock("@/mail-core/use-send-account", () => ({
  useSendAccount: (accountId: string) => ({
    identities: stub.sending,
    sendersReady: true,
    sendAccountId: accountId,
    account: (stub.accounts as MailAccount[]).find((account) => account.id === accountId),
    own: stub.accounts[0],
    mailboxes: [],
    myName: "Jonas Weber",
  }),
}));
vi.mock("@/mail-core/signature/use-signatures", async () => {
  const { NO_COMPANY, signaturesOf } = await import("@/mail-core/signature/choice");
  const { EMPTY_BOOK } = await import("@/lib/signature-book");
  return {
    useSignatures: (identities: Identity[]) =>
      signaturesOf(identities, ({ email }) => email, EMPTY_BOOK, NO_COMPANY, true),
  };
});
vi.mock("@/mail-core/use-send-route", () => ({
  useSendRoute: () => ({ route: { accountId: "jonas", mailboxes: [] }, viaGroup: false }),
}));
vi.mock("@/external-accounts/queries", () => ({
  useExternalAccounts: () => ({ data: stub.external, isPending: false }),
}));
vi.mock("./queries", () => ({ useEmail: () => ({ data: stub.source }) }));
vi.mock("./use-eml-forward", () => ({ useEmlForward: () => ({}) }));
vi.mock("./inline-image-urls", () => {
  const images = { done: true, urls: {} };
  return { useInlineImageUrls: () => images };
});
vi.mock("./remote-images", () => ({ useRemoteImages: () => ({ allowRemote: false }) }));
vi.mock("@/features/pgp/raw-mail", () => ({
  useEncryptedByStalwart: () => ({ done: true, value: false }),
  onlyStalwartEncrypted: () => false,
}));
vi.mock("./composer-editor", () => ({ useComposerEditor: () => stub.editor }));
vi.mock("./composer-images", () => ({ useComposerImages: () => ({ setImages: () => {} }) }));
vi.mock("./composer-files", () => ({
  useComposerFiles: () => ({}),
  useSharedFiles: () => {},
  outgoingMail: () => ({}),
  useOutgoing: () => () => ({}),
}));
vi.mock("./use-held-files", () => ({ useHeldFiles: () => ({}) }));
vi.mock("./use-sender-after-move", () => ({ useSenderAfterMove: () => {} }));
vi.mock("./composer-draft", () => ({ useComposerDraft: () => ({}) }));
vi.mock("./use-encrypted-send", () => ({ useEncryptedSend: () => ({}) }));
vi.mock("./composer-send", () => ({ sendWith: () => () => {} }));
vi.mock("./empty-question", () => ({ useEmptyQuestion: () => ({}) }));
vi.mock("./take-back", () => ({ useTakeBack: () => () => {} }));
vi.mock("../company/legal-footer", () => ({ useLegalFooter: () => ({}) }));
vi.mock("../pgp/autocrypt", () => ({ useAutocryptHeader: () => undefined }));
vi.mock("@/mail-core/external-question", () => ({ useExternalQuestion: () => ({}) }));
vi.mock("@/mail-core/send-settings", () => ({ useUndoSeconds: () => 0 }));
vi.mock("@/contacts-core/use-suggestions", () => ({ useAddressSuggestions: () => [] }));
vi.mock("@/directory/queries", () => ({ usePrincipals: () => ({ data: [] }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: () => {} }) }));

const identity = (email: string): Identity => ({
  id: email,
  name: "Jonas Weber",
  email,
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature: "",
});

const senders = [identity(JONAS), identity(INFO)];

const to = (email: string) => [{ name: null, email }];

const mail = (from: string, recipient: string, copy?: string) =>
  ({
    id: "m1",
    from: to(from),
    to: to(recipient),
    cc: copy ? to(copy) : null,
    replyTo: null,
    mailboxIds: { inbox: true },
    subject: "Angebot",
    receivedAt: "2026-12-01T08:00:00Z",
    sentAt: null,
    bodyValues: {},
    textBody: [],
    htmlBody: [],
    attachments: [],
    messageId: null,
    references: null,
  }) as unknown as EmailDetail;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

/** Editor und Schnellantwort zur selben Mail, sonst im persönlichen Posteingang. */
const answer = (mode: ComposeMode = "reply", accountId = "jonas") =>
  renderHook(
    () => ({
      composer: useComposer({
        accountId,
        mode,
        sourceEmailId: mode === "new" ? undefined : "m1",
      }),
      reply: useReplyAddresses(),
    }),
    { wrapper },
  ).result;

const emails = (addresses: { email: string }[]) => addresses.map((address) => address.email);

type Result = ReturnType<typeof answer>;

/** `initialized` steht schon, bevor die gefüllten Felder gerendert sind; `act` holt das nach. */
const filled = async (result: Result) => {
  await waitFor(() => expect(result.current.composer.state.initialized.current).toBe(true));
  await act(async () => {});
};

beforeEach(() => {
  stub.accounts = [
    { id: "jonas", name: JONAS, isPersonal: true, isReadOnly: false, kind: "own" },
    { id: "info", name: INFO, isPersonal: false, isReadOnly: false, kind: "shared" },
  ];
  stub.sending = senders;
  stub.external = [];
  stub.listed = true;
  stub.identities = {
    jonas: async () => senders,
    info: async () => [identity(INFO)],
  };
});
afterEach(cleanup);

describe("useComposer: wer „ich“ ist", () => {
  it("antwortet auf eine Mail von info@ an info@, wie die Schnellantwort", async () => {
    const source = mail(INFO, JONAS);
    stub.source = source;
    const result = answer();
    await filled(result);
    await waitFor(() => expect(result.current.reply.of("jonas")).toEqual([JONAS]));
    expect(emails(result.current.composer.state.to)).toEqual([INFO]);
    expect(replyTarget(source, result.current.reply.of("jonas"), [])).toEqual({
      kind: "name",
      name: "info",
    });
  });
});

describe("useComposer: „Allen antworten“ und „Gesendet“", () => {
  it.each([
    { box: "jonas", source: mail(PETRA, JONAS, INFO), to: [PETRA], cc: [INFO] },
    { box: "info", source: mail(PETRA, INFO, JONAS), to: [PETRA], cc: [JONAS] },
  ])("behält in $box die Adresse des anderen Postfachs", async ({ box, source, to, cc }) => {
    stub.source = source;
    stub.sending = box === "info" ? [identity(INFO)] : senders;
    const result = answer("replyAll", box);
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual(to);
    expect(emails(result.current.composer.state.cc)).toEqual(cc);
  });

  it.each([
    { box: "jonas", from: JONAS },
    { box: "info", from: INFO },
  ])("antwortet in „Gesendet“ von $box an den Empfänger", async ({ box, from }) => {
    stub.source = mail(from, PETRA);
    stub.sending = box === "info" ? [identity(INFO)] : senders;
    const result = answer("reply", box);
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual([PETRA]);
  });
});

describe("useComposer: Warten auf die eigenen Adressen", () => {
  it("füllt eine Antwort erst, wenn die Identitäten von info@ da sind", async () => {
    const pending = Promise.withResolvers<unknown[]>();
    const asked = vi.fn(() => pending.promise);
    stub.identities.info = asked;
    stub.source = mail(INFO, JONAS);
    const result = answer();
    await waitFor(() => expect(asked).toHaveBeenCalled());
    expect(result.current.composer.state.initialized.current).toBe(false);
    pending.resolve([identity(INFO)]);
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual([INFO]);
  });

  it("füllt eine neue Mail, ohne darauf zu warten", async () => {
    stub.identities.info = () => new Promise(() => {});
    stub.source = undefined;
    await filled(answer("new"));
  });
});

describe("useComposer: verbundene Postfächer (Gmail, …)", () => {
  beforeEach(() => {
    stub.external = [{ email: GMAIL }];
  });

  it("antwortet in „Gesendet“ auf eine von dort gesendete Mail an den Empfänger", async () => {
    stub.source = mail(GMAIL, PETRA);
    const result = answer();
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual([PETRA]);
  });

  it("setzt die eigene Adresse dort bei „Allen antworten“ nicht in Cc", async () => {
    stub.source = mail(PETRA, GMAIL);
    const result = answer("replyAll");
    await filled(result);
    expect(emails(result.current.composer.state.cc)).toEqual([]);
  });
});

describe("useComposer: unvollständige Postfachliste", () => {
  it("füllt erst, wenn info@ in der Liste stehen kann", async () => {
    const all = stub.accounts;
    stub.accounts = all.slice(0, 1);
    stub.listed = false;
    stub.source = mail(INFO, JONAS);
    const hook = renderHook(
      () => useComposer({ accountId: "jonas", mode: "reply", sourceEmailId: "m1" }),
      { wrapper },
    );
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(hook.result.current.state.initialized.current).toBe(false);
    stub.accounts = all;
    stub.listed = true;
    hook.rerender();
    await waitFor(() => expect(hook.result.current.state.initialized.current).toBe(true));
    await act(async () => {});
    expect(emails(hook.result.current.state.to)).toEqual([INFO]);
  });
});

describe("useComposer: als info@ Gesendetes im persönlichen „Gesendet“", () => {
  const sent = (copy?: string) => ({ ...mail(INFO, PETRA, copy), mailboxIds: { sent: true } });

  it("antwortet an den Empfänger, wie die Schnellantwort", async () => {
    const source = sent();
    stub.source = source;
    const result = answer();
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual([PETRA]);
    expect(replyTarget(source, result.current.reply.of("jonas", source), [])).toEqual({
      kind: "name",
      name: "petra",
    });
  });

  it("setzt bei „Allen antworten“ keine eigene Adresse in Cc", async () => {
    stub.source = sent(JONAS);
    const result = answer("replyAll");
    await filled(result);
    expect(emails(result.current.composer.state.to)).toEqual([PETRA]);
    expect(emails(result.current.composer.state.cc)).toEqual([]);
  });
});
