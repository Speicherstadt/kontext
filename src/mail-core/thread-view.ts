/**
 * Whether the mail lists show one line per conversation (like Gmail) or every mail on its own, as
 * it came in (the default). Per device, like the colour scheme; storage may be missing.
 */
import { storedChoice } from "@/lib/stored-choice";

const threads = storedChoice<"on" | "off">("kontext.mail.threads", ["on", "off"], "off");

export const setThreadView = (on: boolean) => threads.set(on ? "on" : "off");
export const useThreadView = (): boolean => threads.use() === "on";
