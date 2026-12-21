/**
 * PGP in der Mail-Ansicht: Eine verschlüsselte Mail öffnet sich nach dem Entsperren des eigenen
 * Schlüssels (kept-unlocked.ts) und zeigt Text und Anhänge, im Browser entschlüsselt; eine
 * unterschriebene sagt, wessen Unterschrift es ist und ob sie stimmt (src/lib/pgp-mail.ts).
 */
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  FileText,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { useTheme } from "@/components/theme/use-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFittedFrame } from "@/components/use-fitted-frame";
import type { EmailDetail } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { downloadBlob } from "@/lib/download";
import { formatSize } from "@/lib/format";
import { mailDocument, sanitizeMailHtml, textToHtml } from "@/lib/html";
import { unlockKey } from "@/lib/pgp";
import { checkSigned, type ReadMail, readEncrypted, type Signature } from "@/lib/pgp-mail";
import { loadedFileRisk, type RiskReason, shownName } from "@/lib/risky-attachment";
import { asDownload } from "@/lib/safe-blob";
import { rememberOpened } from "@/mail-core/opened-mails";
import { type RiskyFile, RiskyHint, useRiskQuestion } from "@/mail-core/risky-files";
import { m } from "@/paraglide/messages";
import { LockNowButton } from "./keep-unlocked";
import { PasskeyUnlockButton } from "./passkey-unlock-button";
import { keepUnlocked, useKnownKeys, useOwnKey, useUnlockedKey } from "./queries";
import { onlyStalwartEncrypted, useEncryptedByStalwart, useRaw } from "./raw-mail";

/** The sender's keys one knows, to check their signature. */
const useSenderKeys = (email: EmailDetail) => {
  const sender = email.from?.[0]?.email.toLowerCase();
  return useKnownKeys()
    .filter((key) => key.email === sender)
    .map((key) => key.publicKey);
};

export const SignatureNote = ({ signature, sender }: { signature: Signature; sender: string }) => {
  if (signature.state === "none") return null;
  const [Icon, tone, text] =
    signature.state === "valid"
      ? [ShieldCheck, "text-ok", m.pgp_signed_valid({ sender })]
      : signature.state === "invalid"
        ? [ShieldAlert, "text-danger", m.pgp_signed_invalid()]
        : [ShieldQuestion, "text-muted", m.pgp_signed_unknown({ sender })];
  return (
    <span className={cn("flex items-center gap-1.5 text-[13px]", tone)}>
      <Icon size={16} aria-hidden="true" /> {text}
    </span>
  );
};

/** A signed (not encrypted) mail: whose signature, checked against the known key. */
export const SignedNote = ({ accountId, email }: { accountId: string; email: EmailDetail }) => {
  const raw = useRaw(accountId, email, true);
  const keys = useSenderKeys(email);
  const { data: signature } = useQuery({
    queryKey: [accountId, "signed", email.id, keys.length],
    queryFn: () => checkSigned(raw.data!, email.contentType ?? "", keys),
    enabled: Boolean(raw.data),
  });
  if (!signature) return null;
  return (
    <div role="note" className="rounded-lg border border-border px-3 py-2">
      <SignatureNote signature={signature} sender={email.from?.[0]?.email ?? ""} />
    </div>
  );
};

export const Unlock = ({ hint }: { hint?: string }) => {
  const { data: own } = useOwnKey();
  const [passphrase, setPassphrase] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!own) return;
    setBusy(true);
    try {
      keepUnlocked(await unlockKey(own.privateKey, passphrase));
    } catch {
      setWrong(true);
    } finally {
      setBusy(false);
    }
  };
  if (!own) return <p className="m-0 text-[14px] text-muted">{m.pgp_no_key()}</p>;
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2">
      <span className="text-[14px]">{hint ?? m.pgp_unlock_hint()}</span>
      <PasskeyUnlockButton onUnlocked={keepUnlocked} />
      <div className="flex max-w-[460px] gap-2">
        <Input
          type="password"
          aria-label={m.pgp_unlock_passphrase()}
          placeholder={m.pgp_unlock_passphrase()}
          value={passphrase}
          autoFocus
          onChange={(event) => {
            setPassphrase(event.target.value);
            setWrong(false);
          }}
        />
        <Button type="submit" variant="primary" disabled={busy || !passphrase}>
          {m.pgp_unlock()}
        </Button>
      </div>
      {wrong ? (
        <span role="alert" className="text-[13px] text-danger">
          {m.pgp_wrong_passphrase()}
        </span>
      ) : null}
    </form>
  );
};

export const Body = ({ read }: { read: Pick<ReadMail, "html" | "text"> }) => {
  const dark = useTheme().theme === "dark";
  const [frame, height] = useFittedFrame(160);
  const document = useMemo(() => {
    const source = read.html ?? textToHtml(read.text);
    return mailDocument(
      sanitizeMailHtml(source, { allowRemote: false, cidUrls: {}, dark, headStyles: true }).html,
      dark,
    );
  }, [read, dark]);
  return (
    <iframe
      ref={frame}
      title={m.mail_body_title()}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={document}
      className="w-full border-0 bg-transparent"
      style={{ height }}
    />
  );
};

type DecryptedFile = ReadMail["attachments"][number];

// The ring inside the edge: the card's overflow-hidden would cut it off (DESIGN.md, focus ring).
const FILE_ROW =
  "flex w-full items-center gap-2.5 px-3 py-2 text-left text-fg no-underline hover:bg-hover focus-visible:-outline-offset-2";

/**
 * A decrypted file. A harmless one is a link that saves it; a risky one is a button that asks
 * first (mail-core/risky-files.tsx), with no address a middle click or "Save link as" could take.
 */
const FileLink = ({
  file,
  url,
  risk,
  ask,
}: {
  file: DecryptedFile;
  url: string;
  risk: RiskReason | null;
  ask: (files: RiskyFile[]) => Promise<boolean>;
}) => {
  const hintId = useId();
  // Direction controls shown as such: the name as it is, not as the sender wants it read.
  const name = shownName(file.name);
  const content = (
    <>
      <FileText size={16} className="shrink-0 text-muted" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] font-medium break-all">{name}</span>
        <span className="text-[11px] text-muted">{formatSize(file.bytes.length)}</span>
      </span>
      <Download size={14} className="shrink-0 text-muted" aria-hidden="true" />
    </>
  );
  const askFirst = async (reason: RiskReason) => {
    if (await ask([{ name, reason }])) {
      downloadBlob(file.bytes as Uint8Array<ArrayBuffer>, file.name);
    }
  };
  return (
    <li className="flex max-w-full flex-col overflow-hidden rounded-lg border border-border">
      {risk ? (
        <button
          type="button"
          onClick={() => void askFirst(risk)}
          aria-describedby={hintId}
          className={FILE_ROW}
        >
          {content}
        </button>
      ) : (
        <a href={url} download={file.name} className={FILE_ROW}>
          {content}
        </a>
      )}
      {risk ? <RiskyHint id={hintId} reason={risk} /> : null}
    </li>
  );
};

/**
 * The attachments of a decrypted mail. `fromOutside`: the outer mail carries
 * Authentication-Results, which Stalwart writes before it encrypts at rest and leaves outside
 * (crates/crypto/src/mime/entity.rs, Unprotected); headers inside are the sender's and count not.
 */
export const Files = ({
  files,
  fromOutside,
}: {
  files: ReadMail["attachments"];
  fromOutside: boolean;
}) => {
  const urls = useMemo(
    () =>
      files.map((file) =>
        // A download, never a page of Kontext, whatever type the sender gave (safe-blob.ts).
        URL.createObjectURL(asDownload(file.bytes as Uint8Array<ArrayBuffer>)),
      ),
    [files],
  );
  useEffect(
    () => () => {
      for (const url of urls) URL.revokeObjectURL(url);
    },
    [urls],
  );
  const risks = useMemo(
    () => files.map((file) => (fromOutside ? loadedFileRisk(file) : null)),
    [files, fromOutside],
  );
  const { ask, dialog } = useRiskQuestion();
  if (!files.length) return null;
  return (
    <>
      <ul
        aria-label={m.mail_attachments()}
        className="m-0 flex list-none flex-wrap items-start gap-2 p-0"
      >
        {files.map((file, index) => (
          <FileLink
            key={urls[index]}
            file={file}
            url={urls[index]!}
            risk={risks[index] ?? null}
            ask={ask}
          />
        ))}
      </ul>
      {dialog}
    </>
  );
};

/** In place of the body of an encrypted mail. */
export const EncryptedMail = ({
  accountId,
  email,
  fromOutside,
}: {
  accountId: string;
  email: EmailDetail;
  fromOutside: boolean;
}) => {
  const key = useUnlockedKey();
  const keys = useSenderKeys(email);
  const raw = useRaw(accountId, email, Boolean(key));
  // Only Stalwart encrypted it (encryption at rest): the sender sent a normal mail.
  const hull = useEncryptedByStalwart(accountId, email).value;
  const { data: read, error } = useQuery({
    queryKey: [accountId, "decrypted", email.id, key?.getFingerprint(), keys.length],
    queryFn: () => readEncrypted(raw.data!, key!, keys),
    enabled: Boolean(key && raw.data),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const byServer = onlyStalwartEncrypted(
    hull,
    read ? { ...read, signed: read.signature.state !== "none" } : undefined,
  );
  useEffect(() => {
    if (read) rememberOpened(email.id, { ...read, signed: read.signature.state !== "none" });
  }, [email.id, read]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border px-3 py-2">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-accent">
          <LockKeyhole size={16} aria-hidden="true" />{" "}
          {byServer ? m.pgp_encrypted_by_server() : m.pgp_encrypted()}
        </span>
        {byServer ? (
          <span className="text-[13px] text-muted">{m.pgp_encrypted_by_server_hint()}</span>
        ) : null}
        {read ? (
          <SignatureNote signature={read.signature} sender={email.from?.[0]?.email ?? ""} />
        ) : null}
        <span className="ml-auto">
          <LockNowButton />
        </span>
      </div>
      {!key ? <Unlock /> : null}
      {error ? (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {m.pgp_cannot_decrypt()}
        </p>
      ) : null}
      {read ? (
        <>
          <Body read={read} />
          <Files files={read.attachments} fromOutside={fromOutside} />
        </>
      ) : key && !error ? (
        <p className="m-0 text-[14px] text-muted">{m.pgp_decrypting()}</p>
      ) : null}
    </div>
  );
};
