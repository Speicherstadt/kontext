/**
 * The Fritzbox's address as Asterisk gets it. "fritz.box" resolves to the Fritzbox's IPv6 address
 * too, and Asterisk picks that one; the box's transports are IPv4 (0.0.0.0:5070), so the REGISTER
 * never leaves ("No response received") and calls in from the IPv4 address would match no
 * endpoint. A name is therefore resolved to IPv4 each time the configuration is written.
 */
import { isIP } from "node:net";
import type { BoxConfig } from "../../server/model/phone-protocol";

export type LookupIpv4 = (host: string) => Promise<string>;

/** The configuration with the registrar as an IPv4 address; a name that does not resolve stays. */
export const withIpv4Registrar = async (
  config: BoxConfig,
  lookupIpv4: LookupIpv4,
): Promise<BoxConfig> => {
  const { line } = config;
  if (!line || line.cloud || isIP(line.registrar)) return config;
  const address = await lookupIpv4(line.registrar).catch(() => line.registrar);
  return { ...config, line: { ...line, registrar: address } };
};

/** PJSIP kann den LiveKit-SIP-Dienst im Docker-Netz über seine IPv4-Adresse erreichen. */
export const withIpv4Trunk = async (
  config: BoxConfig,
  lookupIpv4: LookupIpv4,
): Promise<BoxConfig> => {
  const { trunk } = config;
  if (!trunk || isIP(trunk.host)) return config;
  const host = await lookupIpv4(trunk.host).catch(() => trunk.host);
  return { ...config, trunk: { ...trunk, host } };
};

export type SipDestination = { host: string; port: number };
export type ResolveSipService = (
  name: string,
) => Promise<{ name: string; port: number; priority: number }[]>;

/** SIP-SRV liefert das Netzwerkziel. Die SIP-Kontodomäne bleibt beim Provider. */
export const cloudRegistrar = async (
  registrar: string,
  resolveService: ResolveSipService,
  lookupIpv4: LookupIpv4,
): Promise<SipDestination | undefined> => {
  const match = /^([a-z0-9.-]+)(?::([0-9]+))?$/i.exec(registrar);
  if (!match?.[1]) return undefined;
  const [, host, explicitPort] = match;
  const records =
    explicitPort || isIP(host) ? [] : await resolveService(`_sip._udp.${host}`).catch(() => []);
  // RFC 2782: Ein einzelnes Wurzelziel schließt den Dienst aus. resolveSrv liefert dafür "".
  if (records.length === 1 && [".", ""].includes(records[0]!.name)) {
    throw new Error("SIP über UDP ist für diesen Registrar deaktiviert");
  }
  const candidates = [
    ...records
      .toSorted((a, b) => a.priority - b.priority)
      .map(({ name, port }) => ({
        host: name,
        port,
      })),
    { host, port: explicitPort ? Number(explicitPort) : 5060 },
  ];
  for (const candidate of candidates) {
    if (candidate.port < 1 || candidate.port > 65535) continue;
    const address =
      isIP(candidate.host) === 4
        ? candidate.host
        : await lookupIpv4(candidate.host).catch(() => undefined);
    if (address) return { host: address, port: candidate.port };
  }
  return undefined;
};
