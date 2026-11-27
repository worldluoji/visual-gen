import { describe, expect, it } from "vitest";
import {
  PET_ACTIONS,
  PET_BASE_PROMPT,
  PET_IDENTITY_ANCHOR,
  PET_PROFESSIONS,
  PRELOAD_ACTIONS,
  composePetPrompt,
  findAction,
  findProfession,
  memeCaption,
} from "./pet-templates";

describe("PET_PROFESSIONS", () => {
  it("恰好 6 个模板，名称覆盖传播场景且 id 唯一", () => {
    expect(PET_PROFESSIONS).toHaveLength(6);
    expect(PET_PROFESSIONS.map((p) => p.name)).toEqual([
      "足球运动员",
      "科学家",
      "医生",
      "厨师",
      "宇航员",
      "侦探",
    ]);
    expect(new Set(PET_PROFESSIONS.map((p) => p.id)).size).toBe(
      PET_PROFESSIONS.length,
    );
  });

  it.each(
    PET_PROFESSIONS.map((p) => ({
      name: p.name,
      cardPrompt: p.cardPrompt,
      memePrompt: p.memePrompt,
      style: p.style,
    })),
  )("$name 的卡片/表情包提示词与风格均非空且互不相同", (p) => {
    expect(p.cardPrompt.trim().length).toBeGreaterThan(0);
    expect(p.memePrompt.trim().length).toBeGreaterThan(0);
    expect(p.memePrompt).not.toBe(p.cardPrompt);
    expect(p.style.trim().length).toBeGreaterThan(0);
  });

  it("findProfession 命中返回模板，未命中返回 undefined", () => {
    expect(findProfession(PET_PROFESSIONS[0].id)).toBe(PET_PROFESSIONS[0]);
    expect(findProfession("不存在的职业")).toBeUndefined();
  });
});

describe("PET_ACTIONS", () => {
  it("恰好 5 个动作，预生成集合为点头/卖萌/招手", () => {
    expect(PET_ACTIONS).toHaveLength(5);
    expect(PET_ACTIONS.map((a) => a.name)).toEqual([
      "点头",
      "卖萌",
      "耍赖",
      "吃东西",
      "招手",
    ]);
    expect(PRELOAD_ACTIONS.map((a) => a.name)).toEqual(["点头", "卖萌", "招手"]);
  });

  it("每个动作的 prompt 非空且 id 唯一", () => {
    expect(new Set(PET_ACTIONS.map((a) => a.id)).size).toBe(PET_ACTIONS.length);
    for (const action of PET_ACTIONS) {
      expect(action.prompt.trim().length).toBeGreaterThan(0);
    }
  });

  it("findAction 命中返回动作，未命中返回 undefined", () => {
    expect(findAction(PET_ACTIONS[0].id)).toBe(PET_ACTIONS[0]);
    expect(findAction("不存在的动作")).toBeUndefined();
  });
});

describe("提示词拼装", () => {
  it("PET_BASE_PROMPT 与 PET_IDENTITY_ANCHOR 非空", () => {
    expect(PET_BASE_PROMPT.trim().length).toBeGreaterThan(0);
    expect(PET_IDENTITY_ANCHOR.trim().length).toBeGreaterThan(0);
  });

  it("composePetPrompt 把身份锚定词前置到描述之前", () => {
    expect(composePetPrompt("穿球衣踢球")).toBe(
      `${PET_IDENTITY_ANCHOR}，穿球衣踢球`,
    );
  });

  it.each([
    { name: "旺财", profession: "足球运动员", want: "旺财 · 足球运动员" },
    { name: "Momo", profession: "侦探", want: "Momo · 侦探" },
    { name: "   ", profession: "医生", want: "    · 医生" },
  ])("memeCaption($name, $profession) = $want", ({ name, profession, want }) => {
    expect(memeCaption(name, profession)).toBe(want);
  });
});
