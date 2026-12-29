/**
 * Which way "Vertraulich senden" goes to each recipient (docs/encryption-mail.md,
 * docs/encryption-send.md): with a known PGP key, with a known S/MIME certificate, or as a link
 * with a code.
 */
import type { Hold } from "@/lib/envelope";

type Cert = { email: string; notAfter: string };

export type SendWays = { viaPgp: string[]; viaSmime: string[]; viaLink: string[] };

export const sendWays = (
  /** Lower case. */
  recipients: string[],
  {
    ownAddress,
    ownCert,
    knownKeys,
    knownCerts,
    smimeUsable,
  }: {
    /** The address of one's own PGP key. */
    ownAddress: string | undefined;
    ownCert: Cert | null | undefined;
    knownKeys: { email: string }[];
    knownCerts: Cert[];
    /** One's own certificate belongs to the sending address. */
    smimeUsable: boolean;
  },
): SendWays => {
  const hasKey = (address: string) =>
    address === ownAddress || knownKeys.some((key) => key.email === address);
  const certs = [...(ownCert ? [ownCert] : []), ...knownCerts];
  const hasCert = (address: string) =>
    smimeUsable &&
    certs.some((cert) => cert.email === address && new Date(cert.notAfter) > new Date());
  // Oneself is a recipient like any other (#616). With both ways, one goes along with the others:
  // in their S/MIME mail rather than in a PGP mail of one's own.
  const others = recipients.filter(
    (address) => address !== ownAddress && address !== ownCert?.email,
  );
  const withOthersBySmime =
    !others.some(hasKey) && others.some((address) => !hasKey(address) && hasCert(address));
  // That mail is encrypted to one's own certificate anyway, expired or not: no second way for it.
  const goesAlong = (address: string) => withOthersBySmime && address === ownCert?.email;
  const bySmime = (address: string) => goesAlong(address) || (hasCert(address) && !hasKey(address));
  return {
    viaPgp: recipients.filter((address) => hasKey(address) && !bySmime(address)),
    viaSmime: recipients.filter(bySmime),
    viaLink: recipients.filter(
      (address) => !hasKey(address) && !hasCert(address) && !bySmime(address),
    ),
  };
};

/**
 * Throws when none of the mail's addresses is on any of the ways: never "sent" when nothing goes
 * out, as the form would close and the text be gone.
 */
export const requireReached = (
  addresses: { email: string }[],
  { viaPgp, viaSmime, viaLink }: SendWays,
  message: string,
) => {
  const reached = [...viaPgp, ...viaSmime, ...viaLink];
  if (!addresses.some((address) => reached.includes(address.email.toLowerCase())))
    throw new Error(message);
};

/** Whether the address is among these, without case. */
export const includesAddress = (addresses: string[], email: string) =>
  addresses.some((address) => address.toLowerCase() === email.toLowerCase());

/**
 * The encrypted mails of one way, each with the addresses it goes to. An encrypted mail names the
 * keys or certificates it is for, so everyone in Bcc gets a mail of their own. One's own key is
 * in every mail: one's own address in Bcc goes along with the first.
 */
export const copiesFor = (
  /** To and Cc. */
  shown: { email: string }[],
  bcc: { email: string }[],
  own: string | undefined,
): string[][] => {
  const hidden = bcc
    .map((address) => address.email)
    .filter(
      (email, index, all) =>
        !includesAddress(
          shown.map((address) => address.email),
          email,
        ) && !includesAddress(all.slice(0, index), email),
    );
  const isOwn = (email: string) => email.toLowerCase() === own?.toLowerCase();
  const [first = [], ...others] = [
    ...(shown.length ? [shown.map((address) => address.email)] : []),
    ...hidden.filter((email) => !isOwn(email)).map((email) => [email]),
  ];
  const together = [...first, ...hidden.filter(isOwn)];
  return together.length ? [together, ...others] : [];
};

/** Throws when "Später senden" was chosen and the mail would go at once instead. */
export const requireHoldable = (alone: boolean, hold: Hold | undefined, message: string) => {
  if (!alone && hold && "until" in hold) throw new Error(message);
};
