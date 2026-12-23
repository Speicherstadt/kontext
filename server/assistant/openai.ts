/**
 * The assistant over an API in OpenAI's format (Chat Completions): OpenAI, Mistral, Azure's v1
 * API, and servers of one's own such as Ollama or vLLM. The loop (agent.ts) speaks Claude's
 * Messages API; here its request is written as Chat Completions and the answer read back.
 *
 * Fields as in https://developers.openai.com/api/reference/resources/chat, which Ollama
 * (https://docs.ollama.com/api/openai-compatibility) and Mistral
 * (https://docs.mistral.ai/api/endpoint/chat) share. No limit on the answer's length: OpenAI's
 * newer models refuse `max_tokens`, Mistral documents no `max_completion_tokens`.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { CreateMessage } from "./agent";

const OPENAI_URL = "https://api.openai.com/v1";
/** A model on one's own hardware may think for minutes. */
const TIMEOUT_MS = 5 * 60_000;

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

type Block = Anthropic.ContentBlockParam;

const textOf = (blocks: Block[]) =>
  blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");

const callsOf = (blocks: Block[]): ToolCall[] =>
  blocks.flatMap((block) =>
    block.type === "tool_use"
      ? [
          {
            id: block.id,
            type: "function" as const,
            function: { name: block.name, arguments: JSON.stringify(block.input) },
          },
        ]
      : [],
  );

/** One turn of the loop: the tools' results are messages of their own here. */
const chatMessages = ({ role, content }: Anthropic.MessageParam): ChatMessage[] => {
  if (role === "assistant") {
    if (typeof content === "string") return [{ role, content }];
    const calls = callsOf(content);
    return [
      { role, content: textOf(content) || null, ...(calls.length ? { tool_calls: calls } : {}) },
    ];
  }
  if (typeof content === "string") return [{ role: "user", content }];
  return content.flatMap((block) =>
    block.type === "tool_result"
      ? [{ role: "tool" as const, tool_call_id: block.tool_use_id, content: String(block.content) }]
      : [],
  );
};

/** The request of the loop as Chat Completions. */
export const chatRequest = (params: Anthropic.MessageCreateParamsNonStreaming) => ({
  model: params.model,
  messages: [
    { role: "system" as const, content: String(params.system ?? "") },
    ...params.messages.flatMap(chatMessages),
  ],
  tools: (params.tools as Anthropic.Tool[]).map(({ name, description, input_schema }) => ({
    type: "function" as const,
    function: { name, description, parameters: input_schema },
  })),
});

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({
          content: z.string().nullish(),
          refusal: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string() }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
});

type Choice = z.infer<typeof completionSchema>["choices"][number];

/** Arguments that are no JSON stay text: the tool's schema refuses them and the model learns it. */
const inputOf = (text: string): unknown => {
  try {
    return JSON.parse(text || "{}");
  } catch {
    return text;
  }
};

/** Only a finished answer counts as one, and only a finished request for tools is run (agent.ts). */
const stopReason = ({ finish_reason, message }: Choice): Anthropic.StopReason => {
  if (message.refusal || finish_reason === "content_filter") return "refusal";
  // Some servers end a request for tools with "stop".
  if (finish_reason === "tool_calls" || finish_reason === "stop")
    return message.tool_calls?.length ? "tool_use" : "end_turn";
  // "length", and what a provider adds ("model_length", "error").
  return "max_tokens";
};

/** The answer as a message of the Messages API, with the fields the loop reads. */
export const messageOf = (body: unknown): Anthropic.Message => {
  const choice = completionSchema.parse(body).choices[0]!;
  const text = choice.message.content || choice.message.refusal;
  return {
    role: "assistant",
    content: [
      ...(text ? [{ type: "text", text }] : []),
      ...(choice.message.tool_calls ?? []).map((call) => ({
        type: "tool_use",
        id: call.id,
        name: call.function.name,
        input: inputOf(call.function.arguments),
      })),
    ],
    stop_reason: stopReason(choice),
  } as unknown as Anthropic.Message;
};

/** The errors of the SDK, so that the route answers for both APIs alike (routes.ts). */
const connectionError = (cause: unknown) =>
  new Anthropic.APIConnectionError({
    message: cause instanceof Error ? cause.message : undefined,
    cause: cause instanceof Error ? cause : undefined,
  });

export const openAiCreate =
  ({ url, apiKey }: { url: string; apiKey: string }, base: typeof fetch = fetch): CreateMessage =>
  async (params) => {
    const response = await base(`${(url || OPENAI_URL).replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(chatRequest(params)),
      // The questions go to the address set and to no other.
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw connectionError(error);
    });
    if (!response.ok) {
      const text = (await response.text().catch(() => "")).slice(0, 500);
      throw Anthropic.APIError.generate(response.status, undefined, text, response.headers);
    }
    return response
      .json()
      .then(messageOf)
      .catch((error: unknown) => {
        throw connectionError(error);
      });
  };
