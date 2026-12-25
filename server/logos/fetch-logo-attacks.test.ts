// @vitest-environment node
/** Was eine Website versuchen kann, deren Logo der Server holt: ihn aufhalten oder woandershin lenken. */
import { describe, expect, it } from "vitest";
import { createFetchLogo } from "./fetch-logo";
import { png } from "./test-images";

const PUBLIC = async () => ["93.184.216.34"];
const never = new AbortController().signal;

const page = (html: string) => () => new Response(html);
const image = () => new Response(Buffer.from(png(96)));
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });

const web = (pages: Record<string, () => Response>, resolve = PUBLIC) => {
  const asked: string[] = [];
  const fetch = (async (input: URL | string) => {
    asked.push(String(input));
    return pages[String(input)]?.() ?? new Response("nicht da", { status: 404 });
  }) as typeof globalThis.fetch;
  return { asked, deps: { fetch, resolve } };
};

describe("Abruf eines Logos bei einer böswilligen Website", () => {
  it("gibt nach der Frist auf, auch wenn der Nameserver der Domain nie antwortet", async () => {
    const lookups: string[] = [];
    const { deps } = web({}, (host?: string) => {
      lookups.push(String(host));
      return new Promise<string[]>(() => {});
    });
    const answer = createFetchLogo("Kontext/test", deps, 50)("firma.de", never);
    expect(await Promise.race([answer, new Promise((done) => setTimeout(done, 1000))])).toEqual({
      reached: false,
      logo: null,
    });
    expect(lookups).toEqual(["firma.de"]);
  });

  it("fängt nach der Frist nichts Neues an, wenn jede Antwort sich Zeit lässt", async () => {
    const names = [1, 2, 3, 4, 5].map(
      (n) => `<link rel="icon" href="https://cdn${n}.example/i.png">`,
    );
    const { deps } = web({ "https://firma.de/": page(names.join("")) });
    const lookups: string[] = [];
    const slow = async (host: string) => {
      lookups.push(host);
      if (host !== "firma.de") await new Promise((done) => setTimeout(done, 80));
      return PUBLIC();
    };
    await createFetchLogo("Kontext/test", { ...deps, resolve: slow }, 50)("firma.de", never);
    await new Promise((done) => setTimeout(done, 300));
    expect(lookups).toEqual(["firma.de", "cdn1.example"]);
  });

  it("spricht nur Port 443 an, damit niemand über den Server fremde Dienste abklopft", async () => {
    const { asked, deps } = web({
      "https://firma.de/": page('<link rel="icon" href="https://ziel.example:8443/a.png">'),
      "https://ziel.example:8443/a.png": image,
      "https://firma.de/apple-touch-icon.png": to("https://ziel.example:25/"),
      "https://ziel.example:25/": image,
    });
    const answer = await createFetchLogo("Kontext/test", deps)("firma.de", never);
    expect(asked.filter((url) => url.includes("ziel"))).toEqual([]);
    expect(answer.logo).toBeNull();
  });

  it("schickt keine Zugangsdaten und folgt keiner Kette und keinem http", async () => {
    const { asked, deps } = web({
      "https://firma.de/": page(
        `<link rel="icon" href="https://a:b@ziel.example/1.png"><link rel="icon" href="/kette">`,
      ),
      "https://firma.de/kette": to("https://firma.de/kette"),
      "https://firma.de/apple-touch-icon.png": to("http://ziel.example/2.png"),
      "https://firma.de/favicon.ico": to("https://a:b@ziel.example/3.png"),
    });
    expect((await createFetchLogo("Kontext/test", deps)("firma.de", never)).logo).toBeNull();
    expect(asked.filter((url) => url.includes("ziel"))).toEqual([]);
    expect(asked.filter((url) => url.endsWith("/kette"))).toHaveLength(4);
  });

  for (const address of [
    "10.0.0.5",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd00:ec2::254",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::a00:5",
  ])
    it(`verbindet sich nicht mit ${address}, auch neben einer öffentlichen Adresse`, async () => {
      const { asked, deps } = web({}, async () => ["93.184.216.34", address]);
      expect(await createFetchLogo("Kontext/test", deps)("firma.de", never)).toEqual({
        reached: false,
        logo: null,
      });
      expect(asked).toEqual([]);
    });

  it("liest eine endlose Seite und ein endloses Bild nur bis zur Grenze", async () => {
    const read = { bytes: 0 };
    const endless = () =>
      new Response(
        new ReadableStream({
          pull: (controller) => {
            read.bytes += 65_536;
            controller.enqueue(new Uint8Array(65_536));
          },
        }),
      );
    const { deps } = web({
      "https://firma.de/": endless,
      "https://firma.de/apple-touch-icon.png": endless,
      "https://firma.de/favicon.ico": endless,
    });
    expect((await createFetchLogo("Kontext/test", deps)("firma.de", never)).logo).toBeNull();
    expect(read.bytes).toBeLessThan(1_300_000);
  });
});
