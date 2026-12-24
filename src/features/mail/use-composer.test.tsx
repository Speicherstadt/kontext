import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail, Identity } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { replyTarget } from "@/lib/reply-target";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { useComposer } from "./use-composer";

const JONAS = "jonas@weber-haustechnik.test";
const INFO = "info@weber-haustechnik.test";

/**
 * Jonas' persönliches Postfach und info@. Stalwart führt info@ auch unter den Identitäten der
 * Person (crates/common/src/cache/principals.rs, `build_account_info`). `useOwnAddresses` bleibt
 * echt; alles um das Formular herum, was nichts mit „ich“ zu tun hat, ist ersetzt.
 */
const stub = vi.hoisted(() => ({
  source: undefined as unknown,
  accounts: [] as unknown[],
  identities: {} as Record<string, () => Promise<unknown[]>>,
  editor: { isDestroyed: false, commands: { setContent: () => {}, focus: () => {} } },
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({
  useSession: () => ({ data: { username: "jonas@weber-haustechnik.test" } }),
  isAccountGone: () => false,
}));
vi.mock("@/mail-core/accounts", () => ({
  useMailAccounts: () => stub.accounts,
  identitiesQuery: (_client: unknown, accountId: string) => ({
    queryKey: [accountId, "identities"],
    queryFn: stub.identities[accountId] ?? (async () => []),
  }),
}));
vi.mock("@/mail-core/use-send-account", () => ({
  useSendAccount: (accountId: string) => ({
    identities: senders,
    sendersReady: true,
    sendAccountId: accountId,
    account: (stub.accounts as MailAccount[]).find((account) => account.id === accountId),
    own: stub.accounts[0],
    mailboxes: [],
    myName: "Jonas Weber",
  }),
}));
vi.mock("@/mail-core/use-send-route", () => ({
  useSendRoute: () => ({ route: { accountId: "jonas", mailboxes: [] }, viaGroup: false }),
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

const mail = (from: string, recipient: string) =>
  ({
    id: "m1",
    from: to(from),
    to: to(recipient),
    cc: null,
    replyTo: null,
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

/** Editor und Schnellantwort zur selben Mail im persönlichen Posteingang. */
const answer = () =>
  renderHook(
    () => ({
      composer: useComposer({ accountId: "jonas", mode: "reply", sourceEmailId: "m1" }),
      own: useOwnAddresses(),
    }),
    { wrapper },
  ).result;

const emails = (addresses: { email: string }[]) => addresses.map((address) => address.email);

beforeEach(() => {
  stub.accounts = [
    { id: "jonas", name: JONAS, isPersonal: true, isReadOnly: false, kind: "own" },
    { id: "info", name: INFO, isPersonal: false, isReadOnly: false, kind: "shared" },
  ];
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
    await waitFor(() => expect(result.current.composer.state.initialized.current).toBe(true));
    await waitFor(() => expect(result.current.own.of("jonas")).toEqual([JONAS]));
    expect(emails(result.current.composer.state.to)).toEqual([INFO]);
    expect(replyTarget(source, result.current.own.of("jonas"), [])).toEqual({
      kind: "name",
      name: "info",
    });
  });
});

