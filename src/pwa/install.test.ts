import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useInstallPrompt } from "./install";

const offer = (outcome: "accepted" | "dismissed") =>
  Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn(async () => undefined),
    userChoice: Promise.resolve({ outcome }),
  });

it("bietet die Installation einmal an, auch wenn das Angebot vor dem ersten Leser kam", async () => {
  const event = offer("accepted");
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  const { result } = renderHook(useInstallPrompt);
  const install = result.current;
  await act(async () => expect(await install?.()).toBe(true));
  expect(event.prompt).toHaveBeenCalledTimes(1);
  expect(result.current).toBeNull();
  expect(await install?.()).toBe(false);
});

it("zieht das Angebot zurück, wenn die App installiert ist", () => {
  const { result } = renderHook(useInstallPrompt);
  act(() => void window.dispatchEvent(offer("dismissed")));
  expect(result.current).not.toBeNull();
  act(() => void window.dispatchEvent(new Event("appinstalled")));
  expect(result.current).toBeNull();
});
