import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/search-params";
import { tasksSearchSchema } from "./search-params";

describe("tasksSearchSchema", () => {
  it("leaves out invalid values instead of failing", () => {
    const search = parseSearch("?show=week&board=true&mode=kanban&task=false");
    expect(tasksSearchSchema.parse(search)).toEqual({});
  });

  it("keeps the valid values next to an invalid one", () => {
    expect(tasksSearchSchema.parse(parseSearch("?show=today&mode=kanban&task=t1"))).toEqual({
      show: "today",
      task: "t1",
    });
  });
});
