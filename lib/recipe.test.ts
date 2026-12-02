import { describe, expect, it } from "vitest";
import { IMAGE_PROMPT_MAX_LENGTH } from "./minimax";
import {
  DEFAULT_IMAGE_PREFS,
  DRAFT_KEY,
  IMAGE_PREFS_KEY,
  VIDEO_PREFS_KEY,
  type ImageFormPrefs,
} from "./prefs";
import {
  MAX_RECIPES,
  RECIPE_NAME_MAX_LENGTH,
  RECIPES_KEY,
  addRecipe,
  makeRecipe,
  parseRecipes,
  removeRecipe,
  type Recipe,
} from "./recipe";

const prefs: ImageFormPrefs = { ...DEFAULT_IMAGE_PREFS, n: 4, area: "2K" };

function recipe(
  id: string,
  name: string,
  prompt = "描述",
  value: ImageFormPrefs = DEFAULT_IMAGE_PREFS,
): Recipe {
  return { id, name, prompt, prefs: value };
}

describe("parseRecipes", () => {
  const cases: { name: string; raw: string | null; want: Recipe[] }[] = [
    { name: "null 返回空数组", raw: null, want: [] },
    { name: "损坏 JSON 返回空数组", raw: "{bad", want: [] },
    { name: "非数组 JSON 返回空数组", raw: '{"a":1}', want: [] },
    {
      name: "合法条目回读",
      raw: JSON.stringify([recipe("r1", "赛博夜景", "雨夜街头")]),
      want: [recipe("r1", "赛博夜景", "雨夜街头")],
    },
    {
      name: "脏条目被丢弃（非对象 / 无 id / 空名字 / 非对象 prefs）",
      raw: JSON.stringify([
        1,
        null,
        { name: "无 id" },
        { id: "x", name: "  " },
        { id: "y", name: "坏参数", prefs: "bad" },
        recipe("ok", "保留"),
      ]),
      want: [recipe("ok", "保留")],
    },
    {
      name: "名字与描述按上限截断",
      raw: JSON.stringify([recipe("r1", "名".repeat(50), "描".repeat(IMAGE_PROMPT_MAX_LENGTH + 20))]),
      want: [
        recipe("r1", "名".repeat(RECIPE_NAME_MAX_LENGTH), "描".repeat(IMAGE_PROMPT_MAX_LENGTH)),
      ],
    },
    {
      name: "非法偏好字段回退默认值但保留其他字段",
      raw: JSON.stringify([
        { id: "r1", name: "测试", prompt: "p", prefs: { n: 999, aspectRatio: "3:2" } },
      ]),
      want: [
        recipe("r1", "测试", "p", {
          ...DEFAULT_IMAGE_PREFS,
          aspectRatio: "3:2",
        }),
      ],
    },
    {
      name: "重复 id 只保留第一条",
      raw: JSON.stringify([recipe("r1", "第一"), recipe("r1", "第二")]),
      want: [recipe("r1", "第一")],
    },
    {
      name: "超过上限只保留前 MAX_RECIPES 条",
      raw: JSON.stringify(
        Array.from({ length: MAX_RECIPES + 3 }, (_, i) => recipe(`r${i}`, `配方${i}`)),
      ),
      want: Array.from({ length: MAX_RECIPES }, (_, i) => recipe(`r${i}`, `配方${i}`)),
    },
  ];

  it.each(cases)("$name", ({ raw, want }) => {
    expect(parseRecipes(raw)).toEqual(want);
  });
});

describe("makeRecipe", () => {
  const cases: { name: string; nameInput: string; prompt: string; want: Recipe | null }[] = [
    { name: "空白名字返回 null", nameInput: "   ", prompt: "p", want: null },
    { name: "名字去首尾空白并截断", nameInput: `  ${"名".repeat(50)}  `, prompt: "p", want: recipe("id", "名".repeat(RECIPE_NAME_MAX_LENGTH), "p", prefs) },
    { name: "描述截断到上限", nameInput: "配方", prompt: "描".repeat(IMAGE_PROMPT_MAX_LENGTH + 5), want: recipe("id", "配方", "描".repeat(IMAGE_PROMPT_MAX_LENGTH), prefs) },
  ];

  it.each(cases)("$name", ({ nameInput, prompt, want }) => {
    expect(makeRecipe("id", nameInput, prompt, prefs)).toEqual(want);
  });
});

describe("addRecipe / removeRecipe", () => {
  it("新配方置顶，同 id 覆盖，超过上限截断", () => {
    const start = Array.from({ length: MAX_RECIPES }, (_, i) => recipe(`r${i}`, `配方${i}`));
    const added = addRecipe(start, recipe("new", "新配方"));
    expect(added[0]).toEqual(recipe("new", "新配方"));
    expect(added).toHaveLength(MAX_RECIPES);
    expect(added.some((r) => r.id === `r${MAX_RECIPES - 1}`)).toBe(false);

    const replaced = addRecipe([recipe("r1", "旧"), recipe("r2", "保留")], recipe("r1", "新"));
    expect(replaced).toEqual([recipe("r1", "新"), recipe("r2", "保留")]);
  });

  it("删除按 id 过滤且不修改入参", () => {
    const start = [recipe("r1", "一"), recipe("r2", "二")];
    expect(removeRecipe(start, "r1")).toEqual([recipe("r2", "二")]);
    expect(removeRecipe(start, "不存在")).toEqual(start);
    expect(start).toHaveLength(2);
  });
});

it("配方存储键与既有键不冲突", () => {
  expect(new Set([RECIPES_KEY, IMAGE_PREFS_KEY, VIDEO_PREFS_KEY, DRAFT_KEY]).size).toBe(4);
});
