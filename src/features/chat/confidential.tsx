/**
 * Confidential channels (docs/encryption-chat.md): the app encrypts each message to
 * the members' own OpenPGP keys and signs it with one's own; the server keeps only the cipher text.
 * Opened here with one's unlocked key (src/features/pgp/queries.ts), the signature checked against
 * the author's key.
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, LockKeyhole, ShieldAlert } from "lucide-react";
import { useEffect, useMemo } from "react";
import { send } from "@/chat-core/queries";
import { Button } from "@/components/ui/button";
import { type Channel, isSealed, type Message } from "@/lib/chat";
import type { ChatFile } from "@/lib/chat-cards";
import { groupFingerprint } from "@/lib/pgp";
import { asFile } from "@/lib/safe-blob";
import { decodePayload, encodePayload, sealedFiles } from "@/lib/sealed-chat";
import { m } from "@/paraglide/messages";
import { Unlock } from "../pgp/pgp-mail";
import {
  currentUnlocked,
  useKnownKeysQuery,
  useOwnKey,
  usePgpActions,
  useUnlockedKey,
} from "../pgp/queries";
import { fileUrl } from "./upload";

type MemberKey = { memberId: string; publicKey: string; email: string; fingerprint: string };
type Opened = { text: string; signature: "valid" | "invalid" };

/** What a message holds, as this person may see it. */
export type Shown = Message & { sealed?: "locked" | "opening" | "failed" | Opened["signature"] };

const openpgp = () => import("openpgp");

/** Opened (or written) here before: no second decryption, and one's own shows at once. */
const opened = new Map<string, Opened>();

const keysKey = (channelId: string) => ["chat", "keys", channelId];

const fetchKeys = async (channelId: string) =>
  (await send<{ keys: MemberKey[] }>("GET", `/channels/${encodeURIComponent(channelId)}/keys`))
    .keys;

const channelKeys = (queryClient: QueryClient, channelId: string) =>
  queryClient.fetchQuery({
    queryKey: keysKey(channelId),
    queryFn: () => fetchKeys(channelId),
    staleTime: 60_000,
  });

const membersKeys = async (queryClient: QueryClient, channelId: string) => {
  const key = currentUnlocked();
  if (!key) throw new Error(m.chat_confidential_locked());
  const { readKey } = await openpgp();
  const keys = await channelKeys(queryClient, channelId);
  return {
    key,
    encryptionKeys: await Promise.all(
      keys.map((entry) => readKey({ armoredKey: entry.publicKey })),
    ),
  };
};

/**
 * The text encrypted to every member and signed with one's key; with files, their real names go
 * inside (src/lib/sealed-chat.ts).
 */
export const sealText = async (
  queryClient: QueryClient,
  channelId: string,
  text: string,
  files: ChatFile[] = [],
  format: "markdown" | null = null,
) => {
  const { key, encryptionKeys } = await membersKeys(queryClient, channelId);
  const { createMessage, encrypt } = await openpgp();
  const plain = encodePayload(text, files, format);
  const armored = (await encrypt({
    message: await createMessage({ text: plain }),
    encryptionKeys,
    signingKeys: key,
  })) as string;
  opened.set(armored, { text: plain, signature: "valid" });
  return armored;
};

/** A file's bytes encrypted to every member, as the server keeps them. */
export const sealFile = async (queryClient: QueryClient, channelId: string, file: File) => {
  const { key, encryptionKeys } = await membersKeys(queryClient, channelId);
  const { createMessage, encrypt } = await openpgp();
  const bytes = (await encrypt({
    message: await createMessage({ binary: new Uint8Array(await file.arrayBuffer()) }),
    encryptionKeys,
    signingKeys: key,
    format: "binary",
  })) as Uint8Array;
  return new File([bytes as Uint8Array<ArrayBuffer>], "verschlüsselt", {
    type: "application/octet-stream",
  });
};

/** How files go up in this channel: encrypted in a confidential one, as they are elsewhere. */
export const useSeal = (channel: Pick<Channel, "id" | "confidential">) => {
  const queryClient = useQueryClient();
  return useMemo(
    () =>
      channel.confidential ? (file: File) => sealFile(queryClient, channel.id, file) : undefined,
    [queryClient, channel.id, channel.confidential],
  );
};

/**
 * Eine hier entschlüsselte Datei: die Adresse zum Anzeigen und die Daten selbst, denn die CSP des
 * Servers lässt `fetch` auf keine `blob:`-Adresse.
 */
export type OpenedFile = { url: string; blob: Blob };

/** A message's files, opened here; empty until they are. */
export const useSealedFiles = (files: ChatFile[], enabled: boolean) => {
  const key = useUnlockedKey();
  const ids = files.map((file) => file.id).join(",");
  const { data } = useQuery({
    queryKey: ["chat", "sealed-files", ids, key?.getFingerprint()],
    queryFn: async () => {
      const { decrypt, readMessage } = await openpgp();
      const openedFiles: Record<string, OpenedFile> = {};
      for (const file of files) {
        const response = await fetch(fileUrl(file.id), { credentials: "same-origin" });
        const { data: bytes } = await decrypt({
          message: await readMessage({
            binaryMessage: new Uint8Array(await response.arrayBuffer()),
          }),
          decryptionKeys: key!,
          format: "binary",
        });
        // Photos stay photos; anything else only downloads (safe-blob.ts).
        const blob = asFile(bytes as Uint8Array<ArrayBuffer>, file.type);
        openedFiles[file.id] = { url: URL.createObjectURL(blob), blob };
      }
      return openedFiles;
    },
    enabled: enabled && Boolean(key) && files.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  return useMemo(() => data ?? {}, [data]);
};

const openText = async (queryClient: QueryClient, message: Message): Promise<Opened> => {
  const key = currentUnlocked();
  if (!key) throw new Error("locked");
  const author = (await channelKeys(queryClient, message.channelId)).find(
    (entry) => entry.memberId === message.authorId,
  );
  const { decrypt, readKey, readMessage } = await openpgp();
  const { data, signatures } = await decrypt({
    message: await readMessage({ armoredMessage: message.text }),
    decryptionKeys: key,
    verificationKeys: author ? [await readKey({ armoredKey: author.publicKey })] : [],
  });
  const signature = await (signatures[0]?.verified ?? Promise.reject())
    .then(() => "valid" as const)
    .catch(() => "invalid" as const);
  return { text: data as string, signature };
};

/** The message with its text opened, or why it cannot be. */
export const useOpened = (message: Message): Shown => {
  const sealed = isSealed(message.text);
  const key = useUnlockedKey();
  const queryClient = useQueryClient();
  const known = sealed ? opened.get(message.text) : undefined;
  const { data, isError } = useQuery({
    queryKey: ["chat", "opened", message.id, message.editedAt, key?.getFingerprint()],
    queryFn: async () => {
      const result = await openText(queryClient, message);
      opened.set(message.text, result);
      return result;
    },
    enabled: sealed && Boolean(key) && !known,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  if (!sealed) return message;
  const result = known ?? data;
  if (result) {
    const payload = decodePayload(result.text);
    return {
      ...message,
      text: payload.text,
      format: payload.format,
      files: sealedFiles(payload, message.files),
      sealed: result.signature,
    };
  }
  return {
    ...message,
    text: "",
    files: [],
    sealed: !key ? "locked" : isError ? "failed" : "opening",
  };
};

/** In place of a text that is not open (yet). */
export const SealedLine = ({ state }: { state: NonNullable<Shown["sealed"]> }) => (
  <p className="m-0 flex items-center gap-1.5 rounded-2xl border border-dashed border-border px-3 py-1.5 text-[14px] text-muted md:border-0 md:p-0">
    <LockKeyhole size={14} aria-hidden="true" />
    {state === "locked"
      ? m.chat_confidential_closed()
      : state === "failed"
        ? m.chat_confidential_not_for_you()
        : m.pgp_decrypting()}
  </p>
);

export const ForgedNote = () => (
  <span className="flex items-center gap-1.5 text-[12px] text-danger">
    <ShieldAlert size={14} aria-hidden="true" /> {m.chat_confidential_forged()}
  </span>
);

/** Above the composer of a confidential channel while one's key is locked. */
export const ConfidentialUnlock = () => (
  <div className="rounded-xl border border-border px-3 py-2.5">
    <Unlock hint={m.chat_confidential_unlock_hint()} />
  </div>
);

/**
 * The members whose key is another than the one first seen (trust on first use): kept in one's
 * keys of others (Settings → Verschlüsselung), so it holds on every device. A key seen for the
 * first time is kept without asking; a changed one only once one confirms it.
 */
export const useChangedKeys = (channel: Pick<Channel, "id" | "confidential">) => {
  const known = useKnownKeysQuery();
  const { data: own } = useOwnKey();
  const { remember } = usePgpActions();
  const { data: keys = [] } = useQuery({
    queryKey: keysKey(channel.id),
    queryFn: () => fetchKeys(channel.id),
    enabled: channel.confidential,
  });
  const others = keys.filter((key) => key.email !== own?.email);
  const keep = (key: MemberKey) =>
    remember({ publicKey: key.publicKey, source: "colleague", email: key.email });
  const fresh = known.isSuccess
    ? others.filter((key) => !known.data.some((entry) => entry.email === key.email))
    : [];
  const changed = known.isSuccess
    ? others.filter((key) =>
        known.data.some(
          (entry) => entry.email === key.email && entry.fingerprint !== key.fingerprint,
        ),
      )
    : [];
  const freshIds = fresh.map((key) => key.fingerprint).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per set of new keys
  useEffect(() => {
    for (const key of fresh) void keep(key).catch(() => undefined);
  }, [freshIds]);
  return { changed, confirm: keep };
};

/** Above a confidential conversation: whose key changed, to compare before writing. */
export const ChangedKeys = ({
  channel,
  nameOf,
}: {
  channel: Pick<Channel, "id" | "confidential">;
  nameOf: (id: string) => string;
}) => {
  const { changed, confirm } = useChangedKeys(channel);
  if (!changed.length) return null;
  return (
    <div className="flex flex-col gap-2 px-4 pt-3 md:px-6">
      {changed.map((key) => (
        <div
          key={key.memberId}
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-warn/40 bg-warn/5 px-3 py-2 text-[13px]"
        >
          <KeyRound size={16} className="shrink-0 text-warn" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {m.chat_key_changed({ name: nameOf(key.memberId) })}{" "}
            <span className="font-mono text-[12px] break-all text-muted">
              {groupFingerprint(key.fingerprint)}
            </span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void confirm(key)}>
            {m.chat_key_confirm()}
          </Button>
        </div>
      ))}
    </div>
  );
};
