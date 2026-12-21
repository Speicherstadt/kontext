// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  attachClientIp,
  CLIENT_IP_HEADER,
  clientIpOf,
  createKontextClientIp,
  remoteAddressOf,
  withClientIp,
} from "./client-ip";

describe("Client-IP-Auflösung", () => {
  it("Angriff: direkter Aufruf mit gefälschtem X-Forwarded-For ignoriert den Header", () => {
    const resolve = createKontextClientIp();
    const headers = new Headers({ "x-forwarded-for": "198.51.100.9" });
    expect(resolve(headers, "203.0.113.5")).toBe("203.0.113.5");
  });

  it("Angriff: vorangestellte Adresse in X-Forwarded-For hinter einem Proxy wird ignoriert", () => {
    const resolve = createKontextClientIp();
    const headers = new Headers({ "x-forwarded-for": "198.51.100.9, 203.0.113.5" });
    expect(resolve(headers, "172.18.0.2")).toBe("203.0.113.5");
  });

  it("trennt zwei Clients, deren Adresse Caddy aus dem Container-Netz meldet", () => {
    // Caddy setzt X-Forwarded-For auf genau eine Adresse, auch hinter Traefik (deploy/Caddyfile).
    const resolve = createKontextClientIp();
    const caddy = "10.89.250.7";
    const first = new Headers({ "x-forwarded-for": "203.0.113.1" });
    const second = new Headers({ "x-forwarded-for": "203.0.113.2" });
    expect([resolve(first, caddy), resolve(second, caddy)]).toEqual(["203.0.113.1", "203.0.113.2"]);
  });

  it("Angriff: mitgeschickter interner Header x-kontext-client-ip wird immer überschrieben oder entfernt", () => {
    const forged = new Request("https://kontext.test/api/auth/sign-in/stalwart", {
      method: "POST",
      headers: { [CLIENT_IP_HEADER]: "198.51.100.9" },
    });
    attachClientIp(forged, "203.0.113.5");
    expect(withClientIp(forged).headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.5");

    const unknown = new Request("https://kontext.test/api/auth/sign-in/stalwart", {
      method: "POST",
      headers: { [CLIENT_IP_HEADER]: "198.51.100.9" },
    });
    attachClientIp(unknown, null);
    expect(withClientIp(unknown).headers.get(CLIENT_IP_HEADER)).toBeNull();
  });

  it("erlaubt mit TRUSTED_PROXIES mehrere Proxys hintereinander", () => {
    const resolve = createKontextClientIp(["10.0.0.0/8", "172.16.0.0/12"]);
    const headers = new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.2" });
    expect(resolve(headers, "172.18.0.2")).toBe("203.0.113.5");
  });

  it("liefert für gespeicherte Requests die angehängte Adresse statt des Headers", () => {
    const request = new Request("https://kontext.test/dav", {
      headers: { "x-forwarded-for": "198.51.100.9" },
    });
    attachClientIp(request, "203.0.113.5");
    expect(clientIpOf(request)).toBe("203.0.113.5");
  });

  it("liest die Gegenstelle aus Bun.Server.requestIP oder Test-Bindings", () => {
    const request = new Request("https://kontext.test/api/phone/box");
    expect(remoteAddressOf(undefined, request)).toBeUndefined();
    expect(remoteAddressOf({ remoteAddress: "203.0.113.9" }, request)).toBe("203.0.113.9");
    expect(remoteAddressOf({ requestIP: () => ({ address: "172.18.0.2" }) }, request)).toBe(
      "172.18.0.2",
    );
    expect(remoteAddressOf({ requestIP: () => null }, request)).toBeNull();
  });
});
