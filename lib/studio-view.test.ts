import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "./storage";
import {
  WAITING_STAGE_SEC,
  filterHistory,
  resolveLastRequest,
  waitingStage,
} from "./studio-view";

function entry(id: string, prompt: string, pinned = false): HistoryEntry {
  return {
    id,
    createdAt: 1,
    prompt,
    pinned,
    model: "MiniMax-H3-Image",
    aspectRatio: "1:1",
    n: 1,
    images: [],
    failedCount: 0,
  };
}

const ENTRIES = [
  entry("a", "一只猫", true),
  entry("b", "城市夜景"),
  entry("c", "一只狗"),
  entry("d", "Cyberpunk city"),
];

describe("filterHistory 历史检索", () => {
  it.each([
    {
      name: "空查询返回全部",
      query: "",
      pinnedOnly: false,
      want: ["a", "b", "c", "d"],
    },
    {
      name: "纯空白查询返回全部",
      query: "   ",
      pinnedOnly: false,
      want: ["a", "b", "c", "d"],
    },
    { name: "中文关键字", query: "猫", pinnedOnly: false, want: ["a"] },
    { name: "查询忽略首尾空白", query: "  狗  ", pinnedOnly: false, want: ["c"] },
    { name: "英文大小写不敏感", query: "CYBERPUNK", pinnedOnly: false, want: ["d"] },
    { name: "无匹配返回空", query: "不存在的词", pinnedOnly: false, want: [] },
    { name: "仅收藏", query: "", pinnedOnly: true, want: ["a"] },
    { name: "收藏+关键字均命中", query: "猫", pinnedOnly: true, want: ["a"] },
    { name: "收藏但关键字不命中", query: "city", pinnedOnly: true, want: [] },
  ])("$name", ({ query, pinnedOnly, want }) => {
    const got = filterHistory(ENTRIES, { query, pinnedOnly }).map((e) => e.id);
    expect(got).toEqual(want);
  });
});

describe("resolveLastRequest 重试不覆盖原始请求", () => {
  const current = { tag: "original", n: 5 };
  const next = { tag: "retry", n: 2 };
  it.each([
    { name: "普通生成更新请求", current, next, keep: false, want: next },
    { name: "重试保留原请求", current, next, keep: true, want: current },
    { name: "无原请求时回退到新请求", current: null, next, keep: true, want: next },
  ])("$name", ({ current: cur, next: nxt, keep, want }) => {
    expect(resolveLastRequest(cur, nxt, keep)).toBe(want);
  });
});

describe("waitingStage 等待阶段", () => {
  it.each([
    { sec: 0, want: "submitting" },
    { sec: WAITING_STAGE_SEC - 1, want: "submitting" },
    { sec: WAITING_STAGE_SEC, want: "generating" },
    { sec: 600, want: "generating" },
  ])("等待 $sec 秒 => $want", ({ sec, want }) => {
    expect(waitingStage(sec)).toBe(want);
  });
});
