import { describe, expect, it } from "vitest";
import { isJsonObject } from "./http";

describe("isJsonObject", () => {
  const cases: { name: string; value: unknown; want: boolean }[] = [
    { name: "普通对象", value: { prompt: "cat" }, want: true },
    { name: "空对象", value: {}, want: true },
    { name: "null", value: null, want: false },
    { name: "数字", value: 1, want: false },
    { name: "字符串", value: "cat", want: false },
    { name: "数组", value: [1, 2], want: false },
    { name: "undefined", value: undefined, want: false },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(isJsonObject(c.value)).toBe(c.want);
    });
  }
});
