// @vitest-environment node
import { expect, it } from "vitest";
import { createAiSettings } from "./settings";

/** The settings on rows in memory; the "seal" only marks what is sealed. */
const setup = (saved: Record<string, string> = {}) => {
  const rows = new Map(Object.entries(saved));
  const settings = createAiSettings(
    {
      read: async (key) => rows.get(key) ?? null,
      write: async (key, value) => void rows.set(key, value),
      remove: async (key) => void rows.delete(key),
    },
    { seal: async (text) => `sealed:${text}`, open: async (text) => text.replace("sealed:", "") },
  );
  return { rows, settings };
};

const claude = { provider: "anthropic", url: "" } as const;

it("keeps an assistant set up when it had the access to itself", async () => {
  const before = { model: "claude-opus-5-5", apiKey: "sk-ant-old" };
  const { settings } = setup({ assistant: `sealed:${JSON.stringify(before)}` });
  expect(await settings.aiConnection()).toEqual({ ...claude, apiKey: "sk-ant-old" });
  expect(await settings.assistantModel()).toEqual({ ...claude, model: "claude-opus-5-5" });
  expect(await settings.assistantEnabled()).toBeNull();
  // A new key does not lose the model.
  await settings.saveAiConnection({ ...claude, apiKey: "sk-ant-new" });
  expect(await settings.assistantModel()).toEqual({ ...claude, model: "claude-opus-5-5" });
});

it("seals every key, and forgets the assistant's choice with the access", async () => {
  const { rows, settings } = setup();
  const connection = { ...claude, apiKey: "sk-ant-secret" };
  await settings.saveAiConnection(connection);
  await settings.saveSpamAiAccess(connection);
  await settings.saveAssistantModel({ ...claude, model: "claude-haiku-5-5" });
  await settings.saveAssistantEnabled(true);
  for (const value of rows.values())
    expect(value.includes("sk-ant-secret")).toBe(value.startsWith("sealed:"));
  expect(await settings.spamAiAccess()).toEqual(connection);
  await settings.saveAiConnection(null);
  expect(await settings.aiConnection()).toBeNull();
  expect(await settings.assistantModel()).toBeNull();
  expect(await settings.assistantEnabled()).toBeNull();
  // Stalwart still has its copy until the filter followed (spam-ai-sync.ts).
  expect(await settings.spamAiAccess()).toEqual(connection);
});
