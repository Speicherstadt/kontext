import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { dismissPhone, enterPhone, leavePhone, usePhoneStore } from "./phone-store";

it("hält das Telefonat und die ausgeblendeten Anrufe für die ganze App", () => {
  const { result, rerender } = renderHook(usePhoneStore);
  expect(result.current).toEqual({ active: null, dismissed: [] });
  const active = { callId: "p1", token: "t", url: "/rtc" };
  act(() => {
    dismissPhone("p2");
    dismissPhone("p2");
    enterPhone(active);
  });
  expect(result.current).toEqual({ active, dismissed: ["p2"] });
  const held = result.current;
  rerender();
  expect(result.current).toBe(held);
  act(leavePhone);
  expect(result.current).toEqual({ active: null, dismissed: ["p2"] });
});
