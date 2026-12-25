/**
 * Login state. The Kontext server keeps the session (an httpOnly cookie, 90 days, renewed while
 * in use) and Stalwart's tokens; the browser only knows whether it is signed in.
 */
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { createJmapClient, type JmapClient } from "@/jmap/client";
import { holdSignInSecret, prfExtension, prfInput, prfSecret } from "@/lib/prf";
import { asksSecondStep } from "@/lib/second-step-required";
import { assertionJson, isCancelled, requestOptions, type SignInOptions } from "@/lib/webauthn";
import { withinLimit } from "@/lib/within-limit";
import { awaitsShare } from "@/pwa/share-cache";
import { forgetAccountData } from "./account-data";
import { markSignedIn } from "./idle-store";
import { signedOAuthQuery } from "./oauth-query";
import { currentSession, openSignOut, rememberSignOut, settleSignOut } from "./signed-out";

/**
 * "continue": the sign-in was for an OAuth client (Schreibzeug, an agent); the browser goes on.
 * "cancelled": the person closed the browser's passkey dialog; "no-passkeys": the mail server
 * offers none (Stalwart before 1.1.0, or without a public URL).
 */
export type SignInResult =
  | "ok"
  | "mfa"
  | "failed"
  | "limited"
  | "offline"
  | "continue"
  | "cancelled"
  | "no-passkeys";

/** Sends the sign-in to the server and reads its answer. */
const postSignIn = async (
  body: Record<string, unknown>,
  oauthQuery = signedOAuthQuery(window.location.search),
): Promise<SignInResult> => {
  // Solange das Cookie der vorigen Sitzung noch da ist, kann der Server sie beenden.
  await catchUpSignOut();
  try {
    const response = await fetch("/api/auth/sign-in/stalwart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ ...body, ...(oauthQuery ? { oauth_query: oauthQuery } : {}) }),
    });
    if (oauthQuery && (await asksSecondStep(response))) return await signInForSetup(body);
    if (response.status === 401 || response.status === 400) return "failed";
    // Too many wrong tries for this address or login name (server/failures.ts).
    if (response.status === 429) return "limited";
    if (!response.ok) return "offline";
    const answer = (await response.json()) as
      | { status: "ok" | "mfa"; session?: string }
      | { url: string };
    // Ab hier gilt die neue Sitzung; das Cookie der vorigen ist ersetzt.
    if ("url" in answer || answer.status === "ok") settleSignOut(openSignOut());
    if ("url" in answer) {
      // Diese Antwort nennt die neue Sitzung nicht; die App in einem anderen Tab gehört jetzt zu ihr.
      await withinLimit(() => askSession(), SIGN_OUT_STEP_MS);
      window.location.assign(answer.url);
      return "continue";
    }
    if (answer.status === "ok") currentSession.set(answer.session ?? null);
    return answer.status;
  } catch {
    return "offline";
  }
};

/**
 * Die Firma verlangt eine zweite Stufe, bevor Dokumente oder ein Agent die Anmeldung bekommt: Hier erst
 * nur an Kontext anmelden. Die Seite zum Einrichten behält den Auftrag in der Adresse, und die
 * Anmeldung dort bringt ihn zu Ende.
 */
const signInForSetup = async (body: Record<string, unknown>): Promise<SignInResult> => {
  const result = await postSignIn(body, "");
  if (result !== "ok") return result;
  window.location.assign(`/second-step${window.location.search}`);
  return "continue";
};

/**
 * Signs in at the server; "mfa" means the account needs the code from the authenticator app.
 * A page opened by Kontext's sign-in provider carries the request it continues (oauth-query.ts).
 */
export const signIn = (email: string, password: string, code?: string): Promise<SignInResult> =>
  postSignIn({ email, password, ...(code ? { code } : {}) });

/**
 * Signs in with a passkey: Stalwart's challenge (through the server), the browser's dialog, the
 * answer back to the server, which hands it to Stalwart (server/stalwart.ts). The same request asks
 * the passkey for its PRF secret, which unlocks one's PGP key right after (passkey-unlock.ts).
 */
export const signInWithPasskey = async (): Promise<SignInResult> => {
  const options = await fetch("/api/auth/sign-in/stalwart/passkey-options", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: "{}",
  }).catch(() => null);
  if (options?.status === 429) return "limited";
  if (options?.status === 404) return "no-passkeys";
  if (!options?.ok) return "offline";
  try {
    const credential = (await navigator.credentials.get({
      publicKey: {
        ...requestOptions((await options.json()) as SignInOptions),
        extensions: prfExtension(await prfInput()),
      },
    })) as PublicKeyCredential | null;
    if (!credential) return "cancelled";
    // Only the answer goes to the server; the PRF result stays in this tab (prf.ts).
    const result = await postSignIn({ passkey: assertionJson(credential) });
    const secret = prfSecret(credential);
    if (result === "ok" && secret) holdSignInSecret(secret);
    return result;
  } catch (error) {
    if (isCancelled(error)) return "cancelled";
    return "failed";
  }
};

/** Ob der Server die Abmeldung bestätigt hat; mit `session` beendet er nur diese Sitzung. */
const postSignOut = (body: { session?: string }, init: RequestInit): Promise<boolean> =>
  fetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
    ...init,
  }).then(
    ({ ok }) => ok,
    () => false,
  );

/** Merkt sich, dass hier abgemeldet wird; die Sitzung, um die es geht. */
const openThisSignOut = (): string | null => {
  const session = currentSession.get();
  if (session) rememberSignOut(session);
  return session;
};

export const signOut = async (): Promise<void> => {
  const session = openThisSignOut();
  // Die Seite lädt danach neu, auch ohne Antwort: Damit bricht der Browser die Anfrage dabei nicht
  // ab. Erreicht sie den Server nicht, holt der nächste Start sie nach (catchUpSignOut).
  if (await postSignOut({}, { keepalive: true })) settleSignOut(session);
};

/** So lange wartet das Abmelden auf jeden Schritt; dann geht es ohne ihn weiter. */
const SIGN_OUT_STEP_MS = 5_000;

/**
 * Holt ein Abmelden nach, das der Server nicht bestätigt hat; false, wenn es wieder nicht gelingt.
 * Der Server beendet dabei nur die gemerkte Sitzung: Mit dem Cookie kann inzwischen jemand anderes
 * angemeldet sein.
 */
export const catchUpSignOut = async (): Promise<boolean> => {
  const session = openSignOut();
  if (session === null) return true;
  // Wer den Tab gleich nach dem Klick schließt, sagt den anderen nichts mehr: Was sie bis hierher
  // noch gespeichert haben und was er selbst nicht mehr abräumte, geht jetzt. Was seitdem
  // dazukam, bleibt: Geteiltes, das hier auf die Anmeldung wartet, und die Mitteilungen einer neuen.
  const forget = () =>
    forgetAccountData({
      applies: () => openSignOut() === session,
      keepShared: awaitsShare(window.location.search),
    });
  const [done] = await Promise.all([
    postSignOut({ session }, { signal: AbortSignal.timeout(SIGN_OUT_STEP_MS) }),
    withinLimit(forget, SIGN_OUT_STEP_MS),
  ]);
  if (done) settleSignOut(session);
  return done;
};

/** Ob dieser Browser eine Sitzung hat, und merkt sich für das Abmelden, welche; "unknown": keine Antwort. */
export const askSession = async (
  signal?: AbortSignal,
): Promise<"signed-in" | "signed-out" | "unknown"> => {
  try {
    const response = await fetch("/api/auth/get-session", { credentials: "same-origin", signal });
    if (!response.ok) return "unknown";
    const answer = (await response.json()) as { session?: { id?: string } } | null;
    currentSession.set(answer?.session?.id ?? null);
    return answer === null ? "signed-out" : "signed-in";
  } catch {
    return "unknown";
  }
};

export const createAppClient = (
  onUnauthorized: () => void,
  onSecondStepRequired?: () => void,
  own: Pick<Parameters<typeof createJmapClient>[0], "fetch" | "session"> = {},
): JmapClient =>
  createJmapClient({
    origin: window.location.origin,
    onUnauthorized,
    onSecondStepRequired,
    ...own,
  });

export type Auth = {
  client: JmapClient | null;
  login: (email: string, password: string, code?: string) => Promise<SignInResult>;
  loginWithPasskey: () => Promise<SignInResult>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export const AuthProvider = ({
  initialClient,
  makeClient,
  onChange,
  beforeSignOut,
  children,
}: {
  initialClient: JmapClient | null;
  makeClient: () => JmapClient;
  onChange: (client: JmapClient | null) => void;
  /** Runs first on sign-out, e.g. so that Schreibzeug in its frame signs out while it is still there */
  beforeSignOut?: () => Promise<void>;
  children: ReactNode;
}) => {
  const [client, setClient] = useState(initialClient);

  const signedIn = useCallback(
    (result: SignInResult) => {
      if (result === "ok") {
        markSignedIn();
        const next = makeClient();
        setClient(next);
        onChange(next);
      }
      return result;
    },
    [makeClient, onChange],
  );

  const login = useCallback(
    async (email: string, password: string, code?: string) =>
      signedIn(await signIn(email, password, code)),
    [signedIn],
  );

  const loginWithPasskey = useCallback(async () => signedIn(await signInWithPasskey()), [signedIn]);

  const logout = useCallback(async () => {
    // Vor jedem Schritt: Auch wer den Tab gleich schließt, ist danach abgemeldet.
    openThisSignOut();
    if (beforeSignOut) await withinLimit(beforeSignOut, SIGN_OUT_STEP_MS);
    await withinLimit(signOut, SIGN_OUT_STEP_MS);
    setClient(null);
    onChange(null);
  }, [onChange, beforeSignOut]);

  const value = useMemo(
    () => ({ client, login, loginWithPasskey, logout }),
    [client, login, loginWithPasskey, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): Auth => {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth outside AuthProvider");
  return auth;
};

/** The client of a logged-in page; the router guarantees a login there. */
export const useClient = (): JmapClient => {
  const { client } = useAuth();
  if (!client) throw new Error("Not logged in");
  return client;
};
