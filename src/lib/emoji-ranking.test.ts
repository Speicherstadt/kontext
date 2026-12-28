import { describe, expect, it } from "vitest";
import {
  type EmojiUse,
  emojiRanking,
  QUICK_REACTIONS,
  quickEmojis,
  rankEmojis,
} from "./emoji-ranking";

const now = new Date("2026-03-20T15:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const used = (emoji: string, ...days: number[]): EmojiUse[] =>
  days.map((day) => ({ emoji, at: daysAgo(day) }));
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe("rankEmojis", () => {
  it("puts what is used often first, and of equally used ones the later used", () => {
    expect(rankEmojis([...used("🔧", 1), ...used("🚀", 1, 2)], now)).toEqual(["🚀", "🔧"]);
    expect(rankEmojis([...used("🔧", 5), ...used("🚀", 1)], now)).toEqual(["🚀", "🔧"]);
  });

  it("lets a new habit pass an old one of the same frequency after one half-life", () => {
    const habits = (days: number) => [
      ...used("🚀", ...range(0, days - 1)),
      ...used("🔧", ...range(days, days + 100)),
    ];
    expect(rankEmojis(habits(6), now)[0]).toBe("🔧");
    expect(rankEmojis(habits(8), now)[0]).toBe("🚀");
  });

  it("lets two uses from seven days ago weigh as much as one from now", () => {
    expect(rankEmojis([...used("🔧", 6.9, 6.9), ...used("🚀", 0)], now)[0]).toBe("🔧");
    expect(rankEmojis([...used("🔧", 7.1, 7.1), ...used("🚀", 0)], now)[0]).toBe("🚀");
  });

  it("counts a use from a clock that is ahead as one from now", () => {
    expect(rankEmojis([...used("🔧", -30), ...used("🚀", 0, 0)], now)).toEqual(["🚀", "🔧"]);
  });
});

describe("quickEmojis", () => {
  it("is the default without any use, and again once the uses have faded", () => {
    expect(quickEmojis([], now)).toEqual(QUICK_REACTIONS);
    const once = [...used("🔧", 30, 31, 32), ...used("👀", 30, 31, 32)];
    expect(quickEmojis(once, daysAgo(29)).slice(0, 2)).toEqual(["👀", "🔧"]);
    expect(quickEmojis(once, now)).toEqual(QUICK_REACTIONS);
  });

  it("shows a new emoji at once in the last place and leaves the others where they are", () => {
    const before = [...used("🔧", 1, 2, 3), ...used("👀", 1, 2)];
    const row = quickEmojis(before, now);
    expect(row).toEqual(["🔧", "👀", "👍", "❤️", "😂", "🎉", "✅"]);
    expect(quickEmojis([...before, ...used("🚀", 0)], now)).toEqual([...row.slice(0, -1), "🚀"]);
    const busy = [...before, ...used("🚀", 0.1), ...used("🎉", 0, 0, 0), ...used("🧱", 0)];
    expect(quickEmojis(busy, now)).toEqual([...row.slice(0, -1), "🧱"]);
  });

  it("sorts what was used today in the next day", () => {
    const uses = used("🚀", 0, 0);
    expect(quickEmojis(uses, now)).toEqual([...QUICK_REACTIONS.slice(0, -1), "🚀"]);
    expect(quickEmojis(uses, daysAgo(-1))[0]).toBe("🚀");
  });

  it("needs more than one use to move a default", () => {
    expect(quickEmojis(used("🎉", 1), now)).toEqual(QUICK_REACTIONS);
    expect(quickEmojis(used("🚀", 1), now)).toEqual([...QUICK_REACTIONS.slice(0, -1), "🚀"]);
  });

  it("has every emoji once, whatever was used", () => {
    const uses = [..."🚀🔧🧱🏗🎂🍕👍👀"].flatMap((emoji, index) => used(emoji, index, index + 1));
    const row = quickEmojis(uses, now);
    expect(new Set(row).size).toBe(QUICK_REACTIONS.length);
  });
});

describe("emojiRanking", () => {
  it("names as frequent only what one has used, at most two rows", () => {
    expect(emojiRanking([], now).frequent).toEqual([]);
    expect(emojiRanking(used("🔧", 0), now).frequent).toEqual(["🔧"]);
    const many = Array.from({ length: 30 }, (_, index) => used(`e${index}`, index)).flat();
    expect(emojiRanking(many, now).frequent).toHaveLength(16);
  });
});
