// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type Tool, type ToolContext, tool } from "../mcp/tool";
import { askAssistant } from "./agent";
import { messageOf, openAiCreate } from "./openai";

const searchMail = tool({
  name: "search_mail",
  title: "Mails suchen",
  description: "Search mail.",
  scope: "read",
  input: { query: z.string() },
  run: async (_context, { query }) => ({ found: [query] }),
}) as unknown as Tool;

const completion = (finish: string, message: Record<string, unknown>) => ({
  choices: [{ index: 0, finish_reason: finish, message: { role: "assistant", ...message } }],
});

// The shape of Mistral's example (docs.mistral.ai/capabilities/function_calling).
const wantsSearch = (args: string) =>
  completion("tool_calls", {
    content: "",
    tool_calls: [
      { id: "D681PevKs", type: "function", function: { name: "search_mail", arguments: args } },
    ],
  });

type Sent = { url: string; init: RequestInit; body: Record<string, unknown> };

const server = (...answers: unknown[]) => {
  const sent: Sent[] = [];
  const base = (async (url: string, init: RequestInit) => {
    sent.push({ url, init, body: JSON.parse(String(init.body)) });
    const next = answers.shift();
    return next instanceof Response ? next : Response.json(next);
  }) as unknown as typeof fetch;
  return { sent, base };
};

const ask = (base: typeof fetch, connection = { url: "https://api.mistral.ai/v1/", apiKey: "k" }) =>
  askAssistant(
    {
      create: openAiCreate(connection, base),
      model: "mistral-large-latest",
      system: "Kontext",
      tools: [searchMail],
      context: {} as ToolContext,
      guard: { mayWrite: async () => true, log: async () => undefined },
    },
    [{ role: "user", text: "Keller?" }],
  );

describe("the assistant over an API in OpenAI's format", () => {
  it("runs the tools and sends the results back in that format", async () => {
    const { sent, base } = server(
      wantsSearch('{"query":"Keller"}'),
      completion("stop", { content: "Eine Mail von Keller." }),
    );
    expect(await ask(base)).toEqual({
      text: "Eine Mail von Keller.",
      done: [],
      incomplete: false,
    });
    expect(sent[0]!.url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(sent[0]!.init).toMatchObject({
      redirect: "error",
      headers: { authorization: "Bearer k" },
    });
    expect(sent[0]!.body).toEqual({
      model: "mistral-large-latest",
      messages: [
        { role: "system", content: "Kontext" },
        { role: "user", content: "Keller?" },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "search_mail",
            description: "Search mail.",
            parameters: expect.objectContaining({ type: "object", required: ["query"] }),
          },
        },
      ],
    });
    expect((sent[1]!.body.messages as unknown[]).slice(2)).toEqual([
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "D681PevKs",
            type: "function",
            function: { name: "search_mail", arguments: '{"query":"Keller"}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "D681PevKs", content: '{"found":["Keller"]}' },
    ]);
  });

  it("tells the model when its arguments are no JSON", async () => {
    const { sent, base } = server(
      wantsSearch('{"query":'),
      completion("stop", { content: "Moment." }),
    );
    expect((await ask(base)).text).toBe("Moment.");
    const last = (sent[1]!.body.messages as { role: string; content: string }[]).at(-1)!;
    expect(last.role).toBe("tool");
    expect(last.content).not.toContain("found");
  });

  it("asks OpenAI without an address, and a server of one's own without a key", async () => {
    const answer = completion("stop", { content: "Ja." });
    const openai = server(answer);
    await ask(openai.base, { url: "", apiKey: "sk" });
    expect(openai.sent[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    const ollama = server(answer);
    await ask(ollama.base, { url: "http://ollama:11434/v1", apiKey: "" });
    expect(ollama.sent[0]!.init.headers).toEqual({ "content-type": "application/json" });
  });

  it("runs no tool from an answer that was cut off, and says it is incomplete", async () => {
    const cut = wantsSearch('{"query":"Keller"}');
    cut.choices[0]!.finish_reason = "length";
    const { sent, base } = server(cut);
    expect((await ask(base)).incomplete).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it("reads how an answer ended", () => {
    const stop = (finish: string, message = {}) =>
      messageOf(completion(finish, { content: "x", ...message })).stop_reason;
    expect(stop("stop")).toBe("end_turn");
    expect(stop("content_filter")).toBe("refusal");
    expect(stop("stop", { content: null, refusal: "Nein." })).toBe("refusal");
    expect(stop("model_length")).toBe("max_tokens");
    // A request for tools that ends with "stop".
    const calls = wantsSearch("{}").choices[0]!.message;
    expect(messageOf(completion("stop", calls)).stop_reason).toBe("tool_use");
  });

  it("fails like the SDK, which the route knows: refused, unreachable, or no such answer", async () => {
    const failure = (answer: unknown) => ask(server(answer).base).catch((error: unknown) => error);
    const refused = await failure(new Response("bad key", { status: 401 }));
    expect(refused).toBeInstanceOf(Anthropic.AuthenticationError);
    expect(await failure(new Response("<html>"))).toBeInstanceOf(Anthropic.APIError);
    expect(await failure({ error: "x" })).toBeInstanceOf(Anthropic.APIError);
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await ask(offline).catch((error: unknown) => error)).toBeInstanceOf(Anthropic.APIError);
  });
});
