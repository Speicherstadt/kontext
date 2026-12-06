/**
 * Sending through the provider's submission server (RFC 6409) with nodemailer: port 465 with TLS,
 * any other port with STARTTLS. The mail goes out as Kontext stored it (raw), with an explicit
 * envelope, so nothing is rebuilt on the way.
 */
import { errorText, smtpOptions } from "@speicherstadt/mail";
import nodemailer from "nodemailer";
import { NOT_ON_INTERNET, type Pinned, pinHost } from "../internet-host";
import type { Login } from "../migration/imap-source";
import type { Endpoint } from "../migration/providers";

export type SmtpFailure = {
  reason: "login" | "server" | "rejected" | "outside";
  message: string;
};
export type SmtpResult = { ok: true } | { ok: false; error: SmtpFailure };
/** Sent: `refused` are the recipients the server turned down while taking the others. */
export type SendResult = { ok: true; refused: string[] } | { ok: false; error: SmtpFailure };

export type Envelope = { from: string; to: string[] };

export type Smtp = {
  /** Logs in once to see that server and password work. */
  check: (endpoint: Endpoint, login: Login) => Promise<SmtpResult>;
  send: (
    endpoint: Endpoint,
    login: Login,
    envelope: Envelope,
    raw: Uint8Array,
  ) => Promise<SendResult>;
};

/** Why it failed, in the terms of the form: wrong password, server not reached, mail refused. */
const failureOf = (error: unknown): SmtpFailure => {
  const { code, responseCode } = error as {
    code?: string;
    responseCode?: number;
  };
  if (code === "EAUTH" || responseCode === 535)
    return { reason: "login", message: "Anmeldung abgelehnt" };
  const message = error instanceof Error ? errorText(error) : "";
  if (code === "EENVELOPE" || code === "EMESSAGE" || (responseCode && responseCode >= 500))
    return { reason: "rejected", message: message || "Mail abgelehnt" };
  return { reason: "server", message: message || "Server nicht erreichbar" };
};

const OUTSIDE = { ok: false, error: { reason: "outside", message: NOT_ON_INTERNET } } as const;

/**
 * Only to servers on the internet, at the address that was checked (internet-host.ts).
 * `allowPlain` (tests against a local server only) also accepts a server without TLS, inside.
 */
export const createSmtp = (
  allowPlain = false,
  pin: (host: string) => Promise<Pinned | null> = pinHost,
): Smtp => {
  const transportFor = async (endpoint: Endpoint, login: Login) => {
    const target = allowPlain ? { address: endpoint.host } : await pin(endpoint.host);
    if (!target) return null;
    const security = endpoint.port === 465 ? "tls" : allowPlain ? "none" : "starttls";
    return nodemailer.createTransport({
      ...smtpOptions({
        host: target.address,
        port: endpoint.port,
        security,
        user: login.user,
        password: login.password,
      }),
      // Auch ein leerer Benutzername muss an AUTH scheitern statt die Anmeldung zu überspringen.
      auth: { user: login.user, pass: login.password },
      ...(target.servername ? { servername: target.servername } : {}),
      // Lokale Tests dürfen sowohl ohne TLS als auch mit selbstsigniertem STARTTLS laufen.
      ...(allowPlain ? { ignoreTLS: false, tls: { rejectUnauthorized: false } } : {}),
    });
  };

  const check: Smtp["check"] = async (endpoint, login) => {
    const transport = await transportFor(endpoint, login);
    if (!transport) return OUTSIDE;
    try {
      await transport.verify();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: failureOf(error) };
    } finally {
      transport.close();
    }
  };

  const send: Smtp["send"] = async (endpoint, login, envelope, raw) => {
    const transport = await transportFor(endpoint, login);
    if (!transport) return OUTSIDE;
    try {
      // nodemailer only fails when every recipient is refused; the others it reports here.
      const info = await transport.sendMail({ envelope, raw: Buffer.from(raw) });
      return { ok: true, refused: (info.rejected ?? []).map(String) };
    } catch (error) {
      return { ok: false, error: failureOf(error) };
    } finally {
      transport.close();
    }
  };

  return { check, send };
};
