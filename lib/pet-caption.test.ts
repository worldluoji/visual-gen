import { describe, expect, it } from "vitest";
import { MEME_CAPTION_MAX_LENGTH, normalizeMemeCaption } from "./pet-caption";

describe("normalizeMemeCaption", () => {
  const cases: {
    name: string;
    raw: string;
    fallback: string;
    want: string;
  }[] = [
    { name: "空串回退默认文案", raw: "   ", fallback: "小白 · 厨师", want: "小白 · 厨师" },
    { name: "去首尾空白", raw: "  今天也要加油  ", fallback: "默认", want: "今天也要加油" },
    { name: "按上限截断", raw: "字".repeat(MEME_CAPTION_MAX_LENGTH + 10), fallback: "默认", want: "字".repeat(MEME_CAPTION_MAX_LENGTH) },
    { name: "非空且合法时原样保留", raw: "干饭啦", fallback: "默认", want: "干饭啦" },
    { name: "默认文案本身超长也截断", raw: "", fallback: "长".repeat(MEME_CAPTION_MAX_LENGTH + 5), want: "长".repeat(MEME_CAPTION_MAX_LENGTH) },
  ];

  it.each(cases)("$name", ({ raw, fallback, want }) => {
    expect(normalizeMemeCaption(raw, fallback)).toBe(want);
  });
});
