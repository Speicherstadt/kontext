import { describe, expect, it, vi } from "vitest";
import type { BoxConfig } from "../../server/model/phone-protocol";
import { cloudRegistrar, withIpv4Registrar, withIpv4Trunk } from "./registrar";

const config = (registrar: string) =>
  ({ line: { registrar, username: "kontext620", password: "geheim" } }) as BoxConfig;

describe("withIpv4Registrar", () => {
  it("puts the IPv4 address in place of the Fritzbox's name", async () => {
    const resolved = await withIpv4Registrar(config("fritz.box"), async () => "192.168.178.1");
    expect(resolved.line?.registrar).toBe("192.168.178.1");
    expect(resolved.line?.username).toBe("kontext620");
  });

  it("leaves an address as it is, without a lookup", async () => {
    const lookup = async () => {
      throw new Error("no lookup expected");
    };
    expect((await withIpv4Registrar(config("192.168.178.1"), lookup)).line?.registrar).toBe(
      "192.168.178.1",
    );
  });

  it("keeps the name when it does not resolve", async () => {
    const resolved = await withIpv4Registrar(config("fritz.box"), () =>
      Promise.reject(new Error("ENOTFOUND")),
    );
    expect(resolved.line?.registrar).toBe("fritz.box");
  });

  it("leaves a configuration without a line alone", async () => {
    const none = { line: null } as BoxConfig;
    expect(await withIpv4Registrar(none, async () => "1.2.3.4")).toBe(none);
  });
});

it("preserves the provider domain for a cloud phone system", async () => {
  const local = config("pbx.easybell.de");
  const cloud = { ...local, line: { ...local.line!, cloud: true } };
  const lookup = vi.fn(async () => "192.0.2.1");
  expect(await withIpv4Registrar(cloud, lookup)).toBe(cloud);
  expect(lookup).not.toHaveBeenCalled();
});

describe("cloudRegistrar", () => {
  it("uses the SIP SRV port and prefers the lowest priority value", async () => {
    const resolveService = vi.fn(async () => [
      { name: "backup.example.org", port: 5060, priority: 20, weight: 0 },
      { name: "primary.example.org", port: 5064, priority: 10, weight: 0 },
    ]);
    const lookup = vi.fn(async () => "192.0.2.10");
    await expect(cloudRegistrar("pbx.example.org", resolveService, lookup)).resolves.toEqual({
      host: "192.0.2.10",
      port: 5064,
    });
    expect(resolveService).toHaveBeenCalledWith("_sip._udp.pbx.example.org");
    expect(lookup).toHaveBeenCalledWith("primary.example.org");
  });

  it.each([".", ""])("achtet auf ein SRV-Wurzelziel %j", async (name) => {
    const resolveService = async () => [{ name, port: 0, priority: 0 }];
    const lookup = vi.fn(async () => "192.0.2.20");
    await expect(cloudRegistrar("pbx.example.org", resolveService, lookup)).rejects.toThrow(
      "SIP über UDP ist für diesen Registrar deaktiviert",
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  it("falls back to the registrar address when there is no SRV record", async () => {
    const resolveService = async () => {
      throw new Error("ENOTFOUND");
    };
    await expect(
      cloudRegistrar("pbx.example.org", resolveService, async () => "192.0.2.20"),
    ).resolves.toEqual({ host: "192.0.2.20", port: 5060 });
  });
});

it("übergibt Asterisk das LiveKit-SIP-Ziel als IPv4-Adresse", async () => {
  const box = {
    trunk: { host: "sip", port: 5060, username: "test", password: "test" },
  } as BoxConfig;
  const lookup = vi.fn(async () => "192.0.2.40");
  const resolved = await withIpv4Trunk(box, lookup);
  expect(lookup).toHaveBeenCalledWith("sip");
  expect(resolved.trunk).toEqual({ ...box.trunk, host: "192.0.2.40" });
  expect(box.trunk?.host).toBe("sip");
});
