/** A mail as it came, for reading PGP and S/MIME in the browser, and whose encryption it carries. */
import { useQuery } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import type { EmailDetail } from "@/jmap/types";
import { encryptedByStalwart, pgpKind } from "@/lib/pgp-mail";

type RawSource = Pick<EmailDetail, "id" | "blobId">;

/**
 * The hull says Stalwart encrypted it, and nothing inside says otherwise. The preamble stands
 * outside the cipher text, so anyone on the way could add it; what lies inside cannot be changed on
 * the way. Stalwart never signs and always writes the same literal packet
 * (crates/crypto/src/pgp/encrypt.rs, LITERAL_FIELDS; lib/pgp-mail.ts `sealedLikeStalwart`), so
 * content that is signed or sealed otherwise was encrypted by the sender, whatever the preamble says.
 */
export const onlyStalwartEncrypted = (
  hull: boolean,
  opened: { signed?: boolean; sealedLikeStalwart?: boolean } | undefined,
) => hull && (!opened || (!opened.signed && opened.sealedLikeStalwart === true));

export const useRaw = (accountId: string, email: RawSource | undefined, enabled: boolean) => {
  const client = useClient();
  return useQuery({
    queryKey: [accountId, "raw", email?.id],
    queryFn: async () =>
      (await client.download(accountId, email!.blobId, "mail.eml", "message/rfc822")).text(),
    enabled: enabled && Boolean(email),
    staleTime: Number.POSITIVE_INFINITY,
  });
};

/**
 * Whether only Stalwart encrypted a PGP/MIME mail (lib/pgp-mail.ts `encryptedByStalwart`); `done`
 * once that is known: at once for any other mail, else when its raw form is in (or failed to load,
 * then it counts as encrypted by the sender).
 */
export const useEncryptedByStalwart = (
  accountId: string,
  email: (RawSource & Pick<EmailDetail, "contentType">) | null | undefined,
) => {
  const pgpMime = Boolean(email) && pgpKind(email?.contentType, "") === "encrypted";
  const raw = useRaw(accountId, email ?? undefined, pgpMime);
  return {
    done: !pgpMime || raw.isSuccess || raw.isError,
    value: Boolean(raw.data && encryptedByStalwart(raw.data)),
  };
};
