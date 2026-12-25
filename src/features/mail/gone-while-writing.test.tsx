/**
 * Eine Mail wird geschrieben, während ein Postfach wegfällt: das echte Formular (use-composer.ts)
 * gegen den Demo-Server, der wie Stalwart Konten ablehnt, die nicht (mehr) zur Sitzung gehören.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applySession } from "@/auth/session";
import { createDemoServer } from "@/demo/server";
import { createStore, visibleAccounts } from "@/demo/store";
import { applyStateChange } from "@/features/live/use-push";
import { createJmapClient, type JmapClient } from "@/jmap/client";
import type { SentCopy } from "@/lib/sent-copy";
import { type ComposerProps, useComposer } from "./use-composer";

const signedIn = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("@/auth/auth", () => ({ useClient: () => signedIn.client }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  useBlocker: () => undefined,
  useNavigate: () => navigate,
}));

const ORIGIN = window.location.origin;

type Call = [string, { accountId?: string }, string];

/** Die Absender eines nur zum Lesen geteilten Postfachs verweigert Stalwart. */
const isForbidden = (readOnly: string[], [name, { accountId = "" }]: Call) =>
  name === "Identity/get" && readOnly.includes(accountId);

/** `readOnly`: Postfächer von Kolleginnen, die Jonas nur lesen darf (Vertretung). */
const setup = async (
  props: ComposerProps,
  readOnly: string[] = [],
  copies: Record<string, SentCopy> = {},
) => {
  const store = { ...createStore(), user: "jonas" };
  const jonas = store.accounts.find(({ id }) => id === "jonas")!;
  jonas.groups = [...jonas.groups, ...readOnly];
  const handle = createDemoServer(store, ORIGIN);
  const answer = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // Wie über ein Netz: Die Seite zeichnet, während die Antwort unterwegs ist.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const request = new Request(new URL(String(input), ORIGIN), { ...init, signal: null });
    if (request.method === "POST" && new URL(request.url).pathname === "/jmap/") {
      const { methodCalls } = (await request.clone().json()) as { methodCalls: Call[] };
      const visible = visibleAccounts(store).map(({ id }) => id);
      const shared = readOnly.filter((id) => visible.includes(id));
      if (methodCalls.some((call) => isForbidden(shared, call)))
        return Response.json({
          methodResponses: [["error", { type: "forbidden" }, "0"]],
          sessionState: visible.join(),
        });
    }
    if (request.url.endsWith("/api/company/sent-copies")) return Response.json({ copies });
    const response = (await handle(request))!;
    // Stalwart nennt nur Mitgliedern die Adresse eines Postfachs unter den eigenen Absendern.
    if (!response.headers.get("content-type")?.includes("json")) return response;
    const body = await response.json();
    for (const [name, result] of body?.methodResponses ?? []) {
      if (name !== "Identity/get") continue;
      result.list = result.list.filter(
        ({ id }: { id: string }) => !readOnly.some((shared) => id === `identity-${shared}`),
      );
    }
    return Response.json(body, { status: response.status });
  };
  vi.stubGlobal("fetch", answer);
  const client: JmapClient = createJmapClient({ origin: ORIGIN, fetch: answer as typeof fetch });
  signedIn.client = client;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: false } },
  });
  client.onSessionChange((session) => applySession(queryClient, session));
  await queryClient.fetchQuery({ queryKey: ["session"], queryFn: () => client.getSession() });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useComposer(props), { wrapper });
  await waitFor(() => expect(result.current.state.initialized.current).toBe(true));
  await waitFor(() => expect(result.current.identity).toBeDefined());
  const drafts = (accountId: string, subject: string) =>
    [...store.emails.values()].filter(
      (email) =>
        email.accountId === accountId && email.subject === subject && email.keywords.$draft,
    );
  /**
   * Jemand nimmt Jonas das Postfach. Bei einer Vertretung meldet Stalwart das (ShareNotification),
   * bei einer Mitgliedschaft erfährt es die App mit der nächsten Antwort, etwa nach einer neuen Mail
   * im eigenen Postfach (Email).
   */
  const takeAway = async (accountId: string, pushed?: "ShareNotification" | "Email") => {
    jonas.groups = jonas.groups.filter((id) => id !== accountId);
    await act(async () => {
      if (pushed) applyStateChange(queryClient, { jonas: { [pushed]: "2" } });
      else await client.call("Mailbox/get", { accountId: "jonas" });
    });
    await waitFor(async () =>
      expect(Object.keys((await client.getSession()).accounts)).not.toContain(accountId),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  };
  return { result, drafts, takeAway };
};

afterEach(() => {
  cleanup();
  navigate.mockClear();
  vi.unstubAllGlobals();
});

describe("a shared mailbox that goes while a mail is written as it", () => {
  it("keeps the mail written in the own mailbox: closing saves it there", async () => {
    const { result, drafts, takeAway } = await setup({ accountId: "jonas", mode: "new" });
    const info = result.current.sender.identities.find(({ email }) => email.startsWith("info@"))!;
    act(() => result.current.pickIdentity(info.id));
    act(() => result.current.state.setSubject("Angebot 4711"));
    // Der Entwurf liegt im gemeinsamen Postfach, wie beim Schreiben dort.
    await waitFor(() => expect(drafts("info", "Angebot 4711")).toHaveLength(1), { timeout: 5000 });

    await takeAway("info");
    await act(() => result.current.draft.close());
    expect(navigate).toHaveBeenCalled();
    expect(drafts("jonas", "Angebot 4711")).toHaveLength(1);
  }, 15_000);

  // Stalwart streicht die Adresse dann auch aus den eigenen Absendern (crates/jmap/src/identity/get.rs,
  // identity_get_or_create), und diese Antwort kommt vor der neuen Sitzung.
  it("takes the own address when the own senders lose the shared one before the session does", async () => {
    const { result, drafts, takeAway } = await setup({ accountId: "jonas", mode: "new" });
    const info = result.current.sender.identities.find(({ email }) => email.startsWith("info@"))!;
    act(() => result.current.pickIdentity(info.id));
    act(() => result.current.state.setSubject("Angebot 4712"));
    await waitFor(() => expect(result.current.identity?.email).toBe(info.email));

    await takeAway("info", "Email");
    expect(result.current.identity?.email).toBe(result.current.login);
    await act(() => result.current.draft.close());
    expect(navigate).toHaveBeenCalled();
    expect(drafts("jonas", "Angebot 4712")).toHaveLength(1);
  }, 15_000);

  // Der Entwurf liegt dann im eigenen Postfach, und nur die eigenen Absender zeigen den Wegfall.
  it("takes the own address too when the mailbox leaves its sent mails with the sender", async () => {
    const copies = { info: "sender" } as const;
    const { result, takeAway } = await setup({ accountId: "jonas", mode: "new" }, [], copies);
    const info = result.current.sender.identities.find(({ email }) => email.startsWith("info@"))!;
    act(() => result.current.pickIdentity(info.id));
    await takeAway("info");
    expect(result.current.sender.identities.map(({ email }) => email)).not.toContain(info.email);
    expect(result.current.identity?.email).toBe(result.current.login);
  }, 15_000);
});

describe("an answer from a mailbox only shared to read", () => {
  it("keeps the own sender picked when the share is taken back", async () => {
    const { result, takeAway } = await setup({ accountId: "sandra", mode: "new" }, ["sandra"]);
    const other = result.current.sender.identities.find(({ email }) => email.startsWith("info@"))!;
    expect(result.current.sender.sendAccountId).toBe("jonas");
    act(() => result.current.pickIdentity(other.id));
    await takeAway("sandra", "ShareNotification");
    await waitFor(() => expect(result.current.identity?.email).toBeDefined());
    expect(result.current.identity?.email).toBe(other.email);
  }, 15_000);
});

describe("text another app shared, taken into a mail", () => {
  it("becomes a draft without another word: the browser keeps it only once (share-cache.ts)", async () => {
    const prefill = { subject: "Geteilter Link", body: "https://example.test/plan", files: [] };
    const { result, drafts } = await setup({ accountId: "jonas", mode: "new", prefill });
    await act(() => result.current.draft.close());
    expect(navigate).toHaveBeenCalled();
    expect(drafts("jonas", "Geteilter Link")).toHaveLength(1);
  }, 15_000);
});
