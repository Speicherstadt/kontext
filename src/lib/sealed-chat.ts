/**
 * What a confidential chat message holds once opened (docs/encryption-chat.md): its
 * text and, when files go along, their real names and types – the server knows them only as
 * "verschlüsselt". Older messages are the bare text. Pure.
 */
import type { ChatFile } from "./chat-cards";

export type SealedPayload = { text: string; files: ChatFile[]; format: "markdown" | null };

const MARK = "kontext-sealed";

export const encodePayload = (
  text: string,
  files: ChatFile[],
  format: "markdown" | null = null,
): string =>
  files.length || format
    ? JSON.stringify({
        [MARK]: 1,
        text,
        format,
        files: files.map(({ id, name, type, size }) => ({ id, name, type, size })),
      })
    : text;

export const decodePayload = (plain: string): SealedPayload => {
  if (!plain.startsWith(`{"${MARK}":`)) return { text: plain, files: [], format: null };
  try {
    const parsed = JSON.parse(plain) as { text?: unknown; files?: unknown; format?: unknown };
    const files = Array.isArray(parsed.files)
      ? parsed.files.flatMap((file: Partial<ChatFile>) =>
          typeof file?.id === "string" && typeof file.name === "string"
            ? [
                {
                  id: file.id,
                  name: file.name,
                  type: typeof file.type === "string" ? file.type : "application/octet-stream",
                  size: typeof file.size === "number" ? file.size : 0,
                },
              ]
            : [],
        )
      : [];
    return {
      text: typeof parsed.text === "string" ? parsed.text : "",
      files,
      format: parsed.format === "markdown" ? "markdown" : null,
    };
  } catch {
    return { text: plain, files: [], format: null };
  }
};

/** The real files of a message: only those the server really attached to it. */
export const sealedFiles = (payload: SealedPayload, attached: ChatFile[]): ChatFile[] =>
  payload.files.filter((file) => attached.some((stored) => stored.id === file.id));
