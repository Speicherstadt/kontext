/**
 * Which way "Vertraulich senden" goes to each recipient (docs/encryption.md, building blocks 3
 * and 4): with a known PGP key, with a known S/MIME certificate, or as a link with a code.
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

/** Undo and "Später senden" only when one mail goes and nothing else at once. */
export const goesAsOne = ({ viaPgp, viaSmime, viaLink }: SendWays) =>
  !viaLink.length && !(viaPgp.length && viaSmime.length);

/** Throws when "Später senden" was chosen and the mail would go at once instead. */
export const requireHoldable = (alone: boolean, hold: Hold | undefined, message: string) => {
  if (!alone && hold && "until" in hold) throw new Error(message);
};
