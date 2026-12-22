import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { OwnSmime } from "@/lib/smime";
import { keepSmimeOpen, lockSmime, useOpenSmime } from "./queries";

it("hält das geöffnete Zertifikat bis zum Sperren, nur im Arbeitsspeicher", () => {
  const write = vi.spyOn(Storage.prototype, "setItem");
  const own = { certificate: "c" } as unknown as OwnSmime;
  const one = renderHook(useOpenSmime);
  const two = renderHook(useOpenSmime);
  expect(one.result.current).toBeNull();
  act(() => keepSmimeOpen(own));
  expect(one.result.current).toBe(own);
  expect(two.result.current).toBe(own);
  act(lockSmime);
  expect(one.result.current).toBeNull();
  expect(two.result.current).toBeNull();
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});
