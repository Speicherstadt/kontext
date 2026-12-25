// @vitest-environment node
import { expect, it } from "vitest";
import { createFetchLogo } from "./fetch-logo";
import { png } from "./test-images";

const resolve = async (host: string) =>
  host === "intern.example" ? ["10.0.0.5"] : ["93.184.216.34"];

const page = (html: string) => () => new Response(html);
const image = (bytes: Uint8Array) => () => new Response(Buffer.from(bytes));
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });

/** Ein Netz aus festen Antworten; was fehlt, ist 404, `down` gibt gar keine Antwort. */
const web = (pages: Record<string, () => Response>, down: string[] = []) => {
  const asked: string[] = [];
  const fetch = (async (input: URL | string) => {
    const url = new URL(String(input));
    asked.push(url.href);
    if (down.includes(url.hostname)) throw new Error("keine Verbindung");
    return pages[url.href]?.() ?? new Response("nicht da", { status: 404 });
  }) as typeof globalThis.fetch;
  const fetchFor = createFetchLogo("Kontext/test", { fetch, resolve });
  return { asked, fetchLogo: (domain: string) => fetchFor(domain, new AbortController().signal) };
};

it("nimmt das Icon, das die Startseite nennt, nach einer Weiterleitung", async () => {
  const { fetchLogo } = web({
    "https://firma.de/": to("https://www.firma.de/de/"),
    "https://www.firma.de/de/": page('<link rel="icon" href="icon.png">'),
    "https://www.firma.de/de/icon.png": image(png(96)),
  });
  expect(await fetchLogo("firma.de")).toEqual({
    reached: true,
    logo: { type: "image/png", image: Buffer.from(png(96)) },
  });
});

it("fragt www., wenn die Domain selbst nicht antwortet, und die üblichen Adressen", async () => {
  const { fetchLogo, asked } = web(
    {
      "https://www.firma.de/": page("<h1>Firma</h1>"),
      "https://www.firma.de/favicon.ico": image(png(32)),
    },
    ["firma.de"],
  );
  expect((await fetchLogo("firma.de")).logo?.type).toBe("image/png");
  expect(asked).toEqual([
    "https://firma.de/",
    "https://www.firma.de/",
    "https://www.firma.de/apple-touch-icon.png",
    "https://www.firma.de/favicon.ico",
  ]);
});

it("fragt nie eine Adresse im eigenen Netz, auch wenn die Seite sie nennt", async () => {
  const { fetchLogo, asked } = web({
    "https://firma.de/": page('<link rel="icon" href="https://intern.example/geheim.png">'),
    "https://firma.de/favicon.ico": to("https://intern.example/geheim.png"),
    "https://intern.example/geheim.png": image(png(32)),
  });
  expect(await fetchLogo("firma.de")).toEqual({ reached: true, logo: null });
  expect(asked.some((url) => url.includes("intern"))).toBe(false);
  expect(await fetchLogo("intern.example")).toEqual({ reached: false, logo: null });
});

it("unterscheidet „kein Logo“ von „nicht zu erreichen“", async () => {
  expect(await web({ "https://a.de/": page("") }).fetchLogo("a.de")).toEqual({
    reached: true,
    logo: null,
  });
  expect(await web({}, ["a.de", "www.a.de"]).fetchLogo("a.de")).toEqual({
    reached: false,
    logo: null,
  });
  const broken = web({ "https://a.de/": () => new Response("", { status: 503 }) });
  expect(await broken.fetchLogo("a.de")).toEqual({ reached: false, logo: null });
});
