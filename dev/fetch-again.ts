/** Loads a test file, and again after a pause when the other server fails for a moment (503). */
import { setTimeout as pause } from "node:timers/promises";

const PAUSES = [2_000, 5_000, 15_000];

export const fetchAgain = async (url: string, pauses: number[] = PAUSES): Promise<Response> => {
  const response = await fetch(url).catch((error: Error) => error);
  if (response instanceof Response && response.ok) return response;
  const [next, ...later] = pauses;
  const passing = response instanceof Error || response.status >= 500 || response.status === 429;
  if (!passing || next === undefined) {
    const reason = response instanceof Error ? response.message : response.status;
    throw new Error(`${url}: ${reason}`);
  }
  await pause(next);
  return fetchAgain(url, later);
};
