import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  type ActiveCall,
  callEnded,
  declineHere,
  enterCall,
  heardDeclined,
  leaveCall,
  useCallStore,
} from "./call-store";

const call: ActiveCall = { channelId: "c1", token: "t", url: "/rtc", video: false, joinedAt: 1 };

it("hält den Anruf und die Absagen für die ganze App", () => {
  const { result, rerender } = renderHook(useCallStore);
  act(() => {
    heardDeclined("c1", "anna");
    heardDeclined("c1", "anna");
    heardDeclined("c2", "max");
  });
  expect(result.current).toEqual({
    active: null,
    declinedBy: { c1: ["anna"], c2: ["max"] },
    declined: [],
  });
  act(() => enterCall(call));
  expect(result.current.active).toBe(call);
  expect(result.current.declinedBy).toEqual({ c1: [], c2: ["max"] });
  const held = result.current;
  rerender();
  expect(result.current).toBe(held);
  act(leaveCall);
  expect(result.current.active).toBeNull();
});

it("lässt einen abgelehnten Anruf erst nach seinem Ende wieder klingeln", () => {
  const { result } = renderHook(useCallStore);
  act(() => {
    declineHere("c1");
    declineHere("c1");
    declineHere("c2");
  });
  expect(result.current.declined).toEqual(["c1", "c2"]);
  act(() => callEnded("c1"));
  expect(result.current.declined).toEqual(["c2"]);
  const before = result.current;
  act(() => callEnded("c9"));
  expect(result.current).toBe(before);
});
