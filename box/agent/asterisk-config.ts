/**
 * Asterisk's configuration, written whole from what Kontext wants (config.desired): the box signs
 * in at the Fritzbox as an IP phone, sends calls into Kontext over the SIP trunk to LiveKit SIP,
 * and reports every step on the manager interface (AMI, localhost only) as a UserEvent the agent
 * turns into call events; the dialplan itself is in dialplan.ts. Pure.
 */
import type { BoxConfig, DeskPhone } from "../../server/model/phone-protocol";
import { type BoxPaths, deskEndpoint, extensionsConf } from "./dialplan";
import type { SipDestination } from "./registrar";

export type { BoxPaths };
export { extensionsConf };

export type AmiLogin = { username: string; secret: string; port: number };

/** One `key=value` section of an Asterisk .conf file. */
const section = (name: string, entries: [string, string | number][]) =>
  [`[${name}]`, ...entries.map(([key, value]) => `${key}=${value}`), ""].join("\n");

/** Values come from Kontext; nothing in them may open a new line or section. */
const safe = (value: string) => value.replace(/[\r\n[\];]/g, "");

const SIP_PORT = 5070;

/** The endpoint of an extra number, for calls out with it. */
export const lineEndpoint = (id: string) => `fritzbox-${safe(id)}`;

/** One IP phone at the Fritzbox: its login, its registration and the endpoint to call out with. */
const sipLine = (
  name: string,
  registrarValue: string,
  usernameValue: string,
  password: string,
  identify: boolean,
  cloud = false,
  destination?: SipDestination,
) => {
  const registrar = safe(registrarValue);
  const username = safe(usernameValue);
  // Das DNS-Ziel routet die Anfrage, die SIP-URI behält die Kontodomäne (RFC 3263 §4).
  const proxy: [string, string][] = destination
    ? [["outbound_proxy", `sip:${destination.host}:${destination.port}\\;lr`]]
    : [];
  const nat: [string, string][] = cloud
    ? [
        ["rtp_symmetric", "yes"],
        ["force_rport", "yes"],
        ["rewrite_contact", "yes"],
      ]
    : [];
  const registrationInterval = cloud ? 60 : 300;
  return [
    section(`${name}-auth`, [
      ["type", "auth"],
      ["auth_type", "userpass"],
      ["username", username],
      ["password", safe(password)],
    ]),
    section(`${name}-registration`, [
      ["type", "registration"],
      ["transport", "transport-udp"],
      ["outbound_auth", `${name}-auth`],
      ["server_uri", `sip:${registrar}`],
      ...proxy,
      ["client_uri", `sip:${username}@${registrar}`],
      ["contact_user", username],
      ["retry_interval", 30],
      ["forbidden_retry_interval", 300],
      ["expiration", registrationInterval],
    ]),
    section(name, [
      ["type", "aor"],
      ["contact", `sip:${registrar}`],
    ]),
    section(name, [
      ["type", "endpoint"],
      ["transport", "transport-udp"],
      ["context", "kontext-in"],
      ["disallow", "all"],
      ["allow", "alaw,ulaw,g722"],
      ["outbound_auth", `${name}-auth`],
      ["aors", name],
      ["from_user", username],
      ["from_domain", registrar],
      ...proxy,
      ...nat,
      ["direct_media", "no"],
      ["dtmf_mode", "rfc4733"],
    ]),
    ...(identify
      ? [
          section(`${name}-identify`, [
            ["type", "identify"],
            ["endpoint", name],
            ["match", destination?.host ?? registrar],
          ]),
        ]
      : []),
  ];
};

/** A desk phone that signs in here (the box is its registrar); calls from it go to kontext-desk. */
const deskPhone = (desk: DeskPhone) => {
  const name = deskEndpoint(desk.id);
  return [
    section(`${name}-auth`, [
      ["type", "auth"],
      ["auth_type", "userpass"],
      ["username", name],
      ["password", safe(desk.password)],
    ]),
    section(name, [
      ["type", "aor"],
      ["max_contacts", 1],
      ["remove_existing", "yes"],
    ]),
    section(name, [
      ["type", "endpoint"],
      ["transport", "transport-udp"],
      ["context", "kontext-desk"],
      ["disallow", "all"],
      ["allow", "g722,alaw,ulaw"],
      ["auth", `${name}-auth`],
      ["aors", name],
      ["callerid", `"${safe(desk.label).replace(/"/g, "")}" <${desk.extension}>`],
      ["direct_media", "no"],
      ["dtmf_mode", "rfc4733"],
    ]),
  ];
};

export const pjsipConf = (config: BoxConfig, destination?: SipDestination): string => {
  const parts = [
    section("transport-udp", [
      ["type", "transport"],
      ["protocol", "udp"],
      ["bind", `0.0.0.0:${SIP_PORT}`],
    ]),
    section("transport-tcp", [
      ["type", "transport"],
      ["protocol", "tcp"],
      ["bind", `0.0.0.0:${SIP_PORT}`],
    ]),
  ];
  const { line, trunk } = config;
  if (line) {
    parts.push(
      ...sipLine(
        "fritzbox",
        line.registrar,
        line.username,
        line.password,
        true,
        line.cloud,
        destination,
      ),
    );
    // More numbers: more IP phones at the same Fritzbox; calls in still come through the first
    // (matched by address) and tell their line by the number dialled (contact_user).
    for (const extra of config.extraLines) {
      parts.push(
        ...sipLine(
          lineEndpoint(extra.id),
          line.registrar,
          extra.username,
          extra.password,
          false,
          line.cloud,
          destination,
        ),
      );
    }
  }
  for (const desk of config.deskPhones) parts.push(...deskPhone(desk));
  if (trunk) {
    parts.push(
      section("livekit-auth", [
        ["type", "auth"],
        ["auth_type", "userpass"],
        ["username", safe(trunk.username)],
        ["password", safe(trunk.password)],
      ]),
      section("livekit", [
        ["type", "aor"],
        ["contact", `sip:${safe(trunk.host)}:${trunk.port};transport=tcp`],
      ]),
      section("livekit", [
        ["type", "endpoint"],
        ["transport", "transport-tcp"],
        // LiveKit never calls in on its own; anything from it ends there.
        ["context", "kontext-refuse"],
        ["disallow", "all"],
        ["allow", "alaw,ulaw,g722"],
        ["outbound_auth", "livekit-auth"],
        ["aors", "livekit"],
        ["direct_media", "no"],
        // The box sits behind the customer's router: send media back where it comes from.
        ["rtp_symmetric", "yes"],
        ["force_rport", "yes"],
        ["rewrite_contact", "yes"],
        ["dtmf_mode", "rfc4733"],
      ]),
    );
  }
  return parts.join("\n");
};

export const managerConf = (ami: AmiLogin): string =>
  [
    section("general", [
      ["enabled", "yes"],
      ["port", ami.port],
      // Only the agent in the same container (host network) talks to it.
      ["bindaddr", "127.0.0.1"],
    ]),
    section(ami.username, [
      ["secret", safe(ami.secret)],
      ["deny", "0.0.0.0/0.0.0.0"],
      ["permit", "127.0.0.1/255.255.255.255"],
      ["read", "system,call,user"],
      ["write", "system,call,originate"],
    ]),
  ].join("\n");

/** All files Asterisk reads, by name in /etc/asterisk. */
export const asteriskFiles = (
  config: BoxConfig,
  ami: AmiLogin,
  paths: BoxPaths,
  destination?: SipDestination,
): Record<string, string> => ({
  "pjsip.conf": pjsipConf(config, destination),
  "extensions.conf": extensionsConf(config, paths),
  "manager.conf": managerConf(ami),
});
