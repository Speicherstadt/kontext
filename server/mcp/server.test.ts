// @vitest-environment node
import { createMcpEndpoint, toolError } from "@speicherstadt/mcp";
import { describe, expect, it, vi } from "vitest";
import type { Scope } from "./connections";
import type { Reader } from "./reader";
import { handleMcp, type WriteGuard } from "./server";
import type { Writer } from "./writer";

// Das echte Paket, nur beobachtet: Der letzte Test zählt, wie oft ein Endpunkt gebaut wird.
vi.mock("@speicherstadt/mcp", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@speicherstadt/mcp")>();
  return { ...actual, createMcpEndpoint: vi.fn(actual.createMcpEndpoint) };
});

const reader = {
  accounts: async () => [{ id: "a1", name: "jonas@weber-haustechnik.test", personal: true }],
  readMail: async (_accountId: string, emailId: string) => {
    if (emailId === "boom") throw new Error('SQLITE_ERROR: no such table: "secret_keys"');
    throw toolError(`Mail nicht gefunden: ${emailId}`);
  },
} as unknown as Reader;

const writer = {
  createTask: async () => ({ message: "Aufgabe „Rückruf“ angelegt.", taskId: "t1" }),
  createDraft: async ({ attachments = [] }: Parameters<Writer["createDraft"]>[0]) => ({
    message: `Anhänge: ${attachments.map((a) => `${a.name} ${a.contentBase64?.length}`).join()}`,
  }),
} as unknown as Writer;

const rpc = async (
  method: string,
  params: Record<string, unknown> = {},
  scopes: Scope[] = ["read"],
  guard: WriteGuard = { mayWrite: async () => true, log: async () => undefined },
) => {
  const response = await handleMcp(
    new Request("http://kontext.test/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    { context: { reader, writer }, scopes, guard, version: "0.1.0" },
  );
  expect(response.status).toBe(200);
  return (await response.json()) as { result: Record<string, unknown> };
};

type Listed = { name: string; annotations: { readOnlyHint: boolean } };

describe("the MCP endpoint", () => {
  it("introduces itself with instructions", async () => {
    const { result } = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(result.serverInfo).toMatchObject({ name: "kontext", version: "0.1.0" });
    expect(result.instructions).toContain("customer_overview");
  });

  it("offers only read tools to a connection that may only read", async () => {
    const tools = (await rpc("tools/list")).result.tools as Listed[];
    expect(tools.map((tool) => tool.name)).toEqual([
      "list_accounts",
      "search_contacts",
      "customer_overview",
      "search_mail",
      "get_mail",
      "get_attachment",
      "get_thread",
      "list_events",
      "list_colleagues",
      "list_tasks",
    ]);
    expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
  });

  it("adds the write tools with the right to write – none sends or deletes", async () => {
    const tools = (await rpc("tools/list", {}, ["read", "write"])).result.tools as Listed[];
    const writes = tools.filter((tool) => !tool.annotations.readOnlyHint).map((t) => t.name);
    expect(writes).toEqual([
      "create_draft",
      "create_event",
      "create_contact",
      "update_contact",
      "create_task",
      "update_task",
    ]);
    expect(tools.some((tool) => /send|delete/.test(tool.name))).toBe(false);
  });

  it("answers a tool call as JSON text", async () => {
    const { result } = await rpc("tools/call", { name: "list_accounts", arguments: {} });
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content!.text)).toEqual([
      { id: "a1", name: "jonas@weber-haustechnik.test", personal: true },
    ]);
  });

  it("tells the agent what went wrong instead of failing the request", async () => {
    const { result } = await rpc("tools/call", {
      name: "get_mail",
      arguments: { accountId: "a1", emailId: "m9" },
    });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: "text", text: "Mail nicht gefunden: m9" }]);
  });

  it("Angriff: interne Fehlermeldungen (Tabellennamen) erreichen das Modell nicht", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { result } = await rpc("tools/call", {
        name: "get_mail",
        arguments: { accountId: "a1", emailId: "boom" },
      });
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([{ type: "text", text: "Internal error" }]);
      expect(JSON.stringify(result)).not.toContain("secret_keys");
      expect(logged).toHaveBeenCalledOnce();
    } finally {
      logged.mockRestore();
    }
  });

  it("Angriff: DNS-Rebinding mit fremdem Origin oder anderem Schema wird mit 403 abgelehnt", async () => {
    const guard: WriteGuard = { mayWrite: async () => true, log: async () => undefined };
    const options = {
      context: { reader, writer },
      scopes: ["read"] as const,
      guard,
      version: "0.1.0",
      allowedOrigins: ["https://kontext.test"],
    };
    const send = (origin: string) =>
      handleMcp(
        new Request("https://kontext.test/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2025-06-18",
            origin,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: {} }),
        }),
        options,
      );
    expect((await send("https://evil.example")).status).toBe(403);
    expect((await send("http://kontext.test")).status).toBe(403);
    expect((await send("https://kontext.test")).status).toBe(200);
  });

  it("logs a write, and refuses one too many", async () => {
    const log = vi.fn(async () => undefined);
    const call = { name: "create_task", arguments: { title: "Rückruf" } };
    const done = await rpc("tools/call", call, ["read", "write"], {
      mayWrite: async () => true,
      log,
    });
    expect(done.result.isError).toBeUndefined();
    expect(log).toHaveBeenCalledWith("create_task", "Aufgabe „Rückruf“ angelegt.");

    const refused = await rpc("tools/call", call, ["read", "write"], {
      mayWrite: async () => false,
      log,
    });
    expect(refused.result.isError).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("takes 6 MB of attachments as Base64 in one call, a third larger, and no body without end", async () => {
    // The SDK's own limit is 4 MiB; eight million characters are six million bytes.
    const draft = (length: number) =>
      new Request("http://kontext.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_draft",
            arguments: {
              text: "Anbei.",
              attachments: [{ name: "a.pdf", contentBase64: "A".repeat(length) }],
            },
          },
        }),
      });
    const log = vi.fn(async () => undefined);
    const options = {
      context: { reader, writer },
      scopes: ["read", "write"] as const,
      guard: { mayWrite: async () => true, log },
      version: "0.1.0",
    };
    const response = await handleMcp(draft(8_000_000), options);
    expect(response.status).toBe(200);
    expect(log).toHaveBeenCalledWith("create_draft", "Anhänge: a.pdf 8000000");
    expect((await handleMcp(draft(16_000_000), options)).status).toBe(413);
  });

  it("takes 20 attachments on a draft, not 21, and answers too large a file itself", async () => {
    const draft = (attachments: { name: string; contentBase64: string }[]) =>
      rpc("tools/call", { name: "create_draft", arguments: { text: "Anbei.", attachments } }, [
        "read",
        "write",
      ]);
    const small = Array.from({ length: 21 }, () => ({ name: "a", contentBase64: "QUJD" }));
    expect((await draft(small.slice(1))).result.isError).toBeFalsy();
    expect(JSON.stringify(await draft(small))).toMatch(/isError":true|"error"/);
    // Eleven million characters are over 6 MB: the writer says so, not a 413.
    const large = [{ name: "a", contentBase64: "A".repeat(11_000_000) }];
    expect(JSON.stringify(await draft(large))).toContain("a 11000000");
  });

  it("tells an agent how to attach a file, and that get_mail names the parts", async () => {
    const tools = (await rpc("tools/list", {}, ["read", "write"])).result.tools as (Listed & {
      description: string;
      inputSchema: { properties: Record<string, { items?: { properties: object } }> };
    })[];
    const draft = tools.find((tool) => tool.name === "create_draft")!;
    expect(Object.keys(draft.inputSchema.properties.attachments!.items!.properties)).toEqual([
      "name",
      "type",
      "contentBase64",
      "fromEmailId",
      "partId",
      "fromAccountId",
    ]);
    expect(tools.find((tool) => tool.name === "get_mail")!.description).toContain("partId");
  });

  it("does not run a write tool for a connection that may only read", async () => {
    const response = await handleMcp(
      new Request("http://kontext.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "create_task", arguments: { title: "x" } },
        }),
      }),
      {
        context: { reader, writer },
        scopes: ["read"],
        guard: { mayWrite: async () => true, log: async () => undefined },
        version: "0.1.0",
      },
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { error?: { code: number } };
    expect(body.error?.code).toBe(-32602);
  });

  it("answers protocol 2026-07-28 as JSON", async () => {
    const response = await handleMcp(
      new Request("https://kontext.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "tools/call",
          "mcp-name": "list_accounts",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "list_accounts",
            arguments: {},
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        }),
      }),
      {
        context: { reader, writer },
        scopes: ["read"],
        guard: { mayWrite: async () => true, log: async () => undefined },
        version: "0.1.0",
        allowedOrigins: ["https://kontext.test"],
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    const body = (await response.json()) as { result: { content: { text: string }[] } };
    expect(JSON.parse(body.result.content[0]!.text)).toEqual([
      { id: "a1", name: "jonas@weber-haustechnik.test", personal: true },
    ]);
  });

  it("builds one endpoint per list of allowed origins and uses it again", async () => {
    const built = vi.mocked(createMcpEndpoint);
    const ping = (allowedOrigins: string[]) =>
      handleMcp(
        new Request("https://kontext.test/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2025-06-18",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: {} }),
        }),
        {
          context: { reader, writer },
          scopes: ["read"],
          guard: { mayWrite: async () => true, log: async () => undefined },
          version: "0.1.0",
          allowedOrigins,
        },
      );
    const before = built.mock.calls.length;
    expect((await ping(["https://eins.test"])).status).toBe(200);
    expect(built.mock.calls.length).toBe(before + 1);
    expect(built.mock.calls.at(-1)?.[0]).toMatchObject({ allowedOrigins: ["https://eins.test"] });
    expect((await ping(["https://eins.test"])).status).toBe(200);
    expect(built.mock.calls.length).toBe(before + 1);
    expect((await ping(["https://zwei.test"])).status).toBe(200);
    expect(built.mock.calls.length).toBe(before + 2);
    expect((await ping(["https://eins.test"])).status).toBe(200);
    expect(built.mock.calls.length).toBe(before + 2);
  });
});
