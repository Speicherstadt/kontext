/**
 * Womit eine Sitzung angemeldet wurde, vermerkt an ihrem Zugang (`stalwart_grant.second_step`): mit
 * dem Code der Authenticator-App, einem Passkey oder dem Firmenkonto. Leer heißt „nicht belegt“. Ab
 * dem Stichtag der Firma kommt ohne ihn niemand hinein (second-step-gate/, second-step-duty/).
 */
import { z } from "zod";
import type { Grants } from "./auth";
import type { stalwartGrant } from "./db/schema";
import { acceptsCredentials, type Credentials } from "./stalwart";

export type SecondStep = NonNullable<(typeof stalwartGrant.$inferSelect)["secondStep"]>;

/** So lange wartet eine gelungene Anmeldung höchstens auf beide Nachfragen. */
const ASK_TIMEOUT_MS = 5_000;

const accountPassword = z.object({
  methodResponses: z.tuple([
    z.tuple([
      z.literal("x:AccountPassword/get"),
      z.object({
        list: z.tuple([z.object({ otpAuth: z.object({ otpUrl: z.string().nullish() }) })]),
      }),
      z.string(),
    ]),
  ]),
});

/** Ob das Konto hinter dem Token einen Code verlangt; ohne brauchbare Antwort `false`. */
const requiresCode = async (
  stalwartUrl: string,
  accessToken: string,
  signal: AbortSignal,
): Promise<boolean> => {
  try {
    const response = await fetch(`${stalwartUrl}/jmap/`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        using: ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
        methodCalls: [["x:AccountPassword/get", { ids: null }, "0"]],
      }),
      signal,
    });
    const [[, { list }]] = accountPassword.parse(await response.json()).methodResponses;
    return Boolean(list[0].otpAuth.otpUrl);
  } catch {
    console.warn("Zweite Stufe: Stalwart sagt nicht, ob das Konto einen Code hat; kein Vermerk.");
    return false;
  }
};

/**
 * Was eine gelungene Anmeldung bei Stalwart belegt. Ein mitgeschickter Code allein belegt nichts:
 * Ohne eingerichteten Code übergeht Stalwart ihn (`verify_mfa_secret_hash` in
 * crates/directory/src/core/secret.rs, v1.3.2). Deshalb die Frage, ob das Konto einen hat, und danach
 * derselbe Code noch einmal: Die Person könnte ihren erst nach der Anmeldung eingerichtet haben. Bei
 * „anna%admin“ prüft Stalwart Passwort und Code von admin und meldet Annas Konto an (`UsernameParts` in
 * crates/common/src/auth/authentication.rs); ihr Code sagt dann nichts. Passkeys nimmt Stalwart nur mit
 * PIN oder Fingerabdruck an (`FLAG_UV` in crates/common/src/auth/passkey/mod.rs).
 */
export const provenSecondStep = async (
  stalwartUrl: string,
  credentials: Credentials,
  accessToken: string,
): Promise<SecondStep | null> => {
  if ("passkey" in credentials) return "passkey";
  if (!credentials.code || credentials.email.includes("%")) return null;
  const signal = AbortSignal.timeout(ASK_TIMEOUT_MS);
  const proven =
    (await requiresCode(stalwartUrl, accessToken, signal)) &&
    (await acceptsCredentials(stalwartUrl, credentials, signal));
  return proven ? "code" : null;
};

/** Der Vermerk für einen Agenten oder ein App-Passwort, das in der Sitzung von `request` entsteht. */
export type SecondStepFor = (
  request: Request,
  credentials: Credentials,
  accessToken: string,
) => Promise<SecondStep | null>;

/** Der Vermerk dieser Sitzung, sonst das, was die Anmeldung beim Anlegen selbst belegt. */
export const secondStepFor =
  (deps: {
    stalwartUrl: string;
    sessionOf: (request: Request) => Promise<string | null>;
    grants: Pick<Grants, "secondStep">;
  }): SecondStepFor =>
  async (request, credentials, accessToken) => {
    const sessionId = await deps.sessionOf(request);
    return (
      (sessionId && (await deps.grants.secondStep(sessionId))) ||
      provenSecondStep(deps.stalwartUrl, credentials, accessToken)
    );
  };
