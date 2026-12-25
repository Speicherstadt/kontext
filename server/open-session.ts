/**
 * A Kontext session for tokens Stalwart takes: Stalwart's own (sign-in with password or passkey,
 * auth.ts) or the company identity provider's (sign-in with the company account, sso/sign-in.ts).
 * Shared by both so they make the same user, session, grant and cookie.
 */
import { setSessionCookie } from "better-auth/cookies";
import type { SecondStep } from "./second-step";
import { type StalwartTokens, whoAmI } from "./stalwart";

/** The context of a Better Auth endpoint (what setSessionCookie takes). */
type GenericEndpointContext = Parameters<typeof setSessionCookie>[0];

/** The name the person sends mail as, from their Stalwart account (session-info.ts). */
export type NameOf = (accessToken: string, email: string) => Promise<string>;

/** Where a session's tokens come from: the provider's issuer (null: Stalwart) and the second step. */
export type GrantOrigin = { issuer?: string | null; secondStep?: SecondStep | null };

/** Where the session's tokens are kept (auth.ts, createGrants). */
export type SaveGrant = {
  save: (sessionId: string, tokens: StalwartTokens, origin?: GrantOrigin) => Promise<void>;
};

/**
 * Die Person, die Sitzung mit ihrem Zugang zum Mailserver und das Cookie von Better Auth. Zurück
 * gehen die Adresse des Kontos und die Kennung der Sitzung, die niemanden anmeldet
 * (src/auth/signed-out.ts).
 */
export const openSession = async (
  ctx: GenericEndpointContext,
  deps: { stalwartUrl: string; grants: SaveGrant; nameOf: NameOf },
  tokens: StalwartTokens,
  origin: GrantOrigin,
): Promise<{ email: string; session: string }> => {
  // Stalwart may accept a bare name; the account's real address comes from the session.
  const { email } = await whoAmI(deps.stalwartUrl, tokens.accessToken);
  const adapter = ctx.context.internalAdapter;
  const name = await deps.nameOf(tokens.accessToken, email);
  const found = await adapter.findUserByEmail(email);
  // The name goes to Schreibzeug with the sign-in; it follows the one in Stalwart.
  const user = found
    ? found.user.name === name
      ? found.user
      : await adapter.updateUser(found.user.id, { name })
    : await adapter.createUser({ email, name, emailVerified: true }, { method: "stalwart" });
  const session = await adapter.createSession(user.id);
  await deps.grants.save(session.id, tokens, origin);
  await setSessionCookie(ctx, { session, user });
  return { email, session: session.id };
};
