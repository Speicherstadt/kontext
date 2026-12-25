import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { BookRef } from "@/contacts-core/queries";
import { mailSenderKey } from "@/lib/photo";
import { usePictureOf } from "./queries";

/** Ein Adressbuch mit einem Kontakt unter `domain`. */
const book = (
  domain: string,
  about: { isPersonal: boolean; shareWith?: object | null },
): BookRef => ({
  key: domain,
  accountId: domain,
  isPersonal: about.isPersonal,
  owner: "",
  name: domain,
  book: { id: "b", name: domain, isDefault: true, shareWith: about.shareWith } as BookRef["book"],
  mayWrite: true,
});

const BOOKS = [
  book("privat.de", { isPersonal: true, shareWith: null }),
  book("nichtmehr.de", { isPersonal: true, shareWith: { anna: { mayRead: false } } }),
  book("geteilt.de", { isPersonal: true, shareWith: { anna: { mayRead: true } } }),
  book("postfach.de", { isPersonal: false }),
];

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/directory/queries", () => ({
  useMe: () => "jonas",
  usePrincipals: () => ({ data: [] }),
  useColleagueNames: () => [],
}));
vi.mock("@/contacts-core/queries", () => ({
  useBooks: () => ({ books: BOOKS, isPending: false }),
  contactsQuery: (_client: unknown, { key }: BookRef) => ({
    queryKey: [key, "contacts"],
    queryFn: async () => [{ emails: { e: { address: `petra@${key}` } } }],
  }),
}));
const PARTNER = { partners: ["partner.de"], trusted: [], domains: [], enabled: false };
vi.mock("@/mail-core/external-hint", () => ({
  useExternalHint: () => ({ data: PARTNER, isPending: false }),
  useTrustedDomains: () => PARTNER.trusted,
  useShieldedDomains: () => PARTNER.trusted,
  useCompanyDomains: () => PARTNER.trusted,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("nennt dem Server keine Domain, die nur im eigenen, ungeteilten Adressbuch steht", async () => {
  const asked: string[][] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url !== "/api/logos") return Response.json({ photos: {} });
    const { domains } = JSON.parse(String(init?.body)) as { domains: string[] };
    asked.push(domains);
    return Response.json({ logos: Object.fromEntries(domains.map((domain) => [domain, 1])) });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePictureOf(), { wrapper });
  const logo = (domain: string) =>
    result.current(
      mailSenderKey({ name: "Rechnung", email: `rechnung@${domain}` }, [
        `mx.test; dmarc=pass header.from=${domain}`,
      ]),
    ).logo;
  await waitFor(() => expect(logo("geteilt.de")).toBe("/api/logos/geteilt.de?v=1"));
  expect(asked).toEqual([["geteilt.de", "partner.de", "postfach.de"]]);
  expect(logo("postfach.de")).toBeDefined();
  expect(logo("privat.de")).toBeUndefined();
});
