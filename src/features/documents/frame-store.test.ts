import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  connectFrame,
  frameSignedOut,
  signOutFrame,
  updateFrame,
  useFrameState,
} from "./frame-store";

afterEach(() => {
  connectFrame(null);
  vi.useRealTimers();
});

it("hält den Zustand des Rahmens und vergisst ihn, wenn der Rahmen weg ist", () => {
  const { result, rerender } = renderHook(useFrameState);
  act(() => connectFrame(vi.fn()));
  act(() => updateFrame({ title: "Angebot" }));
  act(() => updateFrame({ unsaved: true }));
  expect(result.current).toEqual({ unsaved: true, title: "Angebot" });
  const held = result.current;
  rerender();
  expect(result.current).toBe(held);
  act(() => connectFrame(null));
  expect(result.current).toEqual({ unsaved: false, title: null });
});

it("wartet beim Abmelden auf den Rahmen, höchstens zwei Sekunden", async () => {
  vi.useFakeTimers();
  await signOutFrame();
  const sender = vi.fn();
  connectFrame(sender);
  const answered = signOutFrame();
  expect(sender).toHaveBeenCalledWith({ source: "kontext", type: "logout" });
  frameSignedOut();
  await answered;
  const silent = signOutFrame();
  vi.advanceTimersByTime(2000);
  await silent;
});
