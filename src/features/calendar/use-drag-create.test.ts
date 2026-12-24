import { describe, expect, it } from "vitest";
import { selectedSlot, slotTimes } from "./use-drag-create";

describe("selectedSlot", () => {
  it("runs from the quarter hour pressed down to the one pulled to", () => {
    expect(selectedSlot(605, 688)).toEqual({ top: 600, height: 90 });
  });
  it("keeps the quarter hour pressed when pulled upwards", () => {
    expect(selectedSlot(605, 530)).toEqual({ top: 525, height: 90 });
  });
  it("is at least a quarter hour", () => {
    expect(selectedSlot(605, 606)).toEqual({ top: 600, height: 15 });
  });
  it("stays within the day", () => {
    expect(selectedSlot(1430, 1600)).toEqual({ top: 1425, height: 15 });
    expect(selectedSlot(10, -50)).toEqual({ top: 0, height: 15 });
  });
});

describe("slotTimes", () => {
  it("gives start and end as the calendar's address takes them", () => {
    expect(slotTimes({ day: "2026-12-22", top: 600, height: 90 })).toEqual({
      start: "2026-12-22T10:00",
      end: "2026-12-22T11:30",
    });
  });
  it("ends at midnight of the next day for a range to the end of the day", () => {
    expect(slotTimes({ day: "2026-12-31", top: 1380, height: 60 })).toEqual({
      start: "2026-12-31T23:00",
      end: "2027-01-01T00:00",
    });
  });
});
