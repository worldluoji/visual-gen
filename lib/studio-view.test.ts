import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "./storage";
import {
  WAITING_STAGE_SEC,
  appendReferenceImage,
  collectReferenceImages,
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

describe("appendReferenceImage 多图参考追加", () => {
  const cases: {
    name: string;
    existing: string[];
    image: string;
    max: number;
    want: string[];
  }[] = [
    { name: "空列表追加", existing: [], image: "a", max: 3, want: ["a"] },
    { name: "追加到末尾", existing: ["a"], image: "b", max: 3, want: ["a", "b"] },
    { name: "重复图片不追加", existing: ["a"], image: "a", max: 3, want: ["a"] },
    { name: "空图片忽略", existing: ["a"], image: "", max: 3, want: ["a"] },
    { name: "达到上限忽略", existing: ["a", "b"], image: "c", max: 2, want: ["a", "b"] },
  ];

  it.each(cases)("$name", ({ existing, image, max, want }) => {
    const before = [...existing];
    expect(appendReferenceImage(existing, image, max)).toEqual(want);
    expect(existing).toEqual(before);
  });
});

describe("collectReferenceImages 载入参数回填", () => {
  const cases: {
    name: string;
    entry: Partial<HistoryEntry>;
    want: string[];
  }[] = [
    { name: "无参考图返回空", entry: {}, want: [] },
    {
      name: "多图字段优先",
      entry: {
        referenceImages: ["/generated/90-0.png", "/generated/89-0.jpg"],
        referenceImage: "/generated/88-0.png",
      },
      want: ["/generated/90-0.png", "/generated/89-0.jpg"],
    },
    {
      name: "旧记录用单图字段",
      entry: { referenceImage: "/generated/88-0.png" },
      want: ["/generated/88-0.png"],
    },
    {
      name: "空数组回退旧字段，非法与重复路径被过滤",
      entry: {
        referenceImages: [],
        referenceImage: "/generated/88-0.png",
      },
      want: ["/generated/88-0.png"],
    },
    {
      name: "远端与视频路径被过滤，重复去重",
      entry: {
        referenceImages: [
          "https://x/a.png",
          "/generated/90-0.mp4",
          "/generated/90-0.png",
          "/generated/90-0.png",
        ],
      },
      want: ["/generated/90-0.png"],
    },
  ];

  it.each(cases)("$name", ({ entry, want }) => {
    expect(collectReferenceImages(entry as HistoryEntry)).toEqual(want);
  });
});
