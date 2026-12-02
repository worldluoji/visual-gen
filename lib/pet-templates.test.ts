import { describe, expect, it } from "vitest";
import {
  PET_ACTIONS,
  PET_BASE_PROMPT,
  PET_CUSTOM_PROMPT_MAX_LENGTH,
  PET_GROUP_IDENTITY_ANCHOR,
  PET_IDENTITY_ANCHOR,
  PET_PROFESSIONS,
  PET_SEASONAL_PROFESSIONS,
  PRELOAD_ACTIONS,
  composeGroupPrompt,
  composePetPrompt,
  findAction,
  findProfession,
  memeCaption,
  professionSeq,
  selectPetPrompt,
  validateCustomPetPrompt,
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

describe("自定义模板描述", () => {
  const template = PET_PROFESSIONS[0];

  it.each([
    { name: "未提供视为无自定义", raw: undefined, want: null },
    { name: "null 视为无自定义", raw: null, want: null },
    { name: "空字符串视为无自定义", raw: "", want: null },
    { name: "纯空白视为无自定义", raw: "   ", want: null },
    { name: "非字符串拒绝", raw: 42, want: "自定义描述必须是字符串" },
    {
      name: "超长拒绝",
      raw: "字".repeat(PET_CUSTOM_PROMPT_MAX_LENGTH + 1),
      want: `自定义描述最长 ${PET_CUSTOM_PROMPT_MAX_LENGTH} 字符`,
    },
    { name: "合法描述放行", raw: "穿着汉服的猫咪", want: null },
  ])("validateCustomPetPrompt：$name", ({ raw, want }) => {
    expect(validateCustomPetPrompt(raw)).toBe(want);
  });

  it.each([
    {
      name: "无自定义时卡片用模板 prompt",
      variant: "card" as const,
      custom: undefined,
      want: template.cardPrompt,
    },
    {
      name: "无自定义时表情用模板 prompt",
      variant: "meme" as const,
      custom: "",
      want: template.memePrompt,
    },
    {
      name: "自定义卡片保留半身构图约束",
      variant: "card" as const,
      custom: "  穿着汉服的猫咪  ",
      want: composePetPrompt("穿着汉服的猫咪，半身构图，头顶留出少量空白"),
    },
    {
      name: "自定义表情保留头顶留白，避免文案遮挡",
      variant: "meme" as const,
      custom: "穿着汉服的猫咪",
      want: composePetPrompt(
        "穿着汉服的猫咪，头部与上半身居中，头顶留出大量空白用于文字",
      ),
    },
    {
      name: "自定义超长时截断（路由已校验，此处为防御）",
      variant: "meme" as const,
      custom: "字".repeat(PET_CUSTOM_PROMPT_MAX_LENGTH + 10),
      want: composePetPrompt(
        `${"字".repeat(PET_CUSTOM_PROMPT_MAX_LENGTH)}，头部与上半身居中，头顶留出大量空白用于文字`,
      ),
    },
  ])("selectPetPrompt：$name", ({ variant, custom, want }) => {
    expect(selectPetPrompt(template, variant, custom)).toBe(want);
  });
});

describe("节日主题模板", () => {
  it("6 个节日模板，id 与常规模板均不冲突且提示词完整", () => {
    expect(PET_SEASONAL_PROFESSIONS).toHaveLength(6);
    const all = [...PET_PROFESSIONS, ...PET_SEASONAL_PROFESSIONS];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of PET_SEASONAL_PROFESSIONS) {
      expect(p.cardPrompt.trim().length).toBeGreaterThan(0);
      expect(p.memePrompt.trim().length).toBeGreaterThan(0);
      expect(p.style.trim().length).toBeGreaterThan(0);
    }
  });

  it("findProfession 同时命中常规与节日模板", () => {
    expect(findProfession(PET_SEASONAL_PROFESSIONS[0].id)).toBe(
      PET_SEASONAL_PROFESSIONS[0],
    );
    expect(findProfession(PET_PROFESSIONS[0].id)).toBe(PET_PROFESSIONS[0]);
  });

  it("professionSeq 对所有模板唯一且节日模板接在常规之后", () => {
    const coreSeqs = PET_PROFESSIONS.map((p) => professionSeq(p.id));
    const seasonalSeqs = PET_SEASONAL_PROFESSIONS.map((p) => professionSeq(p.id));
    expect(new Set([...coreSeqs, ...seasonalSeqs]).size).toBe(
      PET_PROFESSIONS.length + PET_SEASONAL_PROFESSIONS.length,
    );
    expect(Math.min(...seasonalSeqs)).toBe(PET_PROFESSIONS.length + 1);
    expect(professionSeq("unknown")).toBe(1);
  });

  it("composeGroupPrompt 把多宠物身份锚定词前置", () => {
    expect(composeGroupPrompt("一起踢球")).toBe(
      `${PET_GROUP_IDENTITY_ANCHOR}，一起踢球`,
    );
  });
});
