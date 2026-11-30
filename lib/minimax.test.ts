import { describe, expect, it } from "vitest";
import {
  AREAS,
  ASPECT_RATIOS,
  CUSTOM_STYLE,
  IMAGE_GENERATIONS_PATH,
  IMAGE_EDITS_PATH,
  IMAGE_PROMPT_MAX_LENGTH,
  MODELS,
  MODEL_DESCRIPTIONS,
  N_MAX,
  REFERENCE_MAX_BYTES,
  STYLE_MAX_LENGTH,
  STYLE_PRESETS,
  STYLE_PROMPTS,
  STYLE_SAMPLE_IMAGES,
  baseRespError,
  buildRequestBody,
  composePrompt,
  imageEndpoint,
  openAIError,
  parseResponse,
  validateParams,
  type GenerationParams,
} from "./minimax";

function makeParams(overrides: Partial<GenerationParams> = {}): GenerationParams {
  return {
    model: "MiniMax-H3-Image",
    prompt: "一只戴帽子的猫",
    aspectRatio: "1:1",
    area: "4K",
    n: 1,
    ...overrides,
  };
}

describe("MODEL_DESCRIPTIONS", () => {
  it("键与 MODELS 完全一致，说明为非空中文短句", () => {
    expect(Object.keys(MODEL_DESCRIPTIONS).sort()).toEqual([...MODELS].sort());
    for (const m of MODELS) {
      const desc = MODEL_DESCRIPTIONS[m];
      expect(desc.trim().length).toBeGreaterThan(0);
      expect(desc.length).toBeLessThanOrEqual(10);
    }
  });
});

describe("STYLE_SAMPLE_IMAGES", () => {
  it("与 STYLE_PRESETS 数量一致且按索引顺序一一对应", () => {
    expect(STYLE_SAMPLE_IMAGES).toHaveLength(STYLE_PRESETS.length);
    STYLE_SAMPLE_IMAGES.forEach((url, i) => {
      expect(url).toBe(`/styles/${i}.png`);
    });
  });

  it("路径为纯 ASCII，避免中文文件名编码问题", () => {
    for (const url of STYLE_SAMPLE_IMAGES) {
      expect(url).toMatch(/^\/styles\/\d+\.png$/);
    }
  });
});

describe("composePrompt", () => {
  it("无风格时原样返回 prompt", () => {
    expect(composePrompt("一只戴帽子的猫")).toBe("一只戴帽子的猫");
    expect(composePrompt("一只戴帽子的猫", "  ")).toBe("一只戴帽子的猫");
  });

  const styleCases: { name: string; style: string; wantIncludes: string[] }[] = [
    {
      name: "日漫：中文风格在前并带英文锚定",
      style: "日漫",
      wantIncludes: ["日式动漫", "anime"],
    },
    {
      name: "写实：带 photorealistic 英文锚定",
      style: "写实",
      wantIncludes: ["写实", "photorealistic"],
    },
    {
      name: "自定义风格：保留原文并前置，不强行翻译",
      style: "复古胶片手绘",
      wantIncludes: ["复古胶片手绘"],
    },
  ];
  for (const c of styleCases) {
    it(c.name, () => {
      const prompt = "一只戴帽子的猫";
      const result = composePrompt(prompt, c.style);
      const promptIndex = result.indexOf(prompt);
      expect(promptIndex).toBeGreaterThan(-1);
      for (const fragment of c.wantIncludes) {
        expect(result).toContain(fragment);
      }
      expect(result.indexOf(c.wantIncludes[0])).toBeLessThan(promptIndex);
    });
  }

  it("16 个预设风格均有比原名更具体的强化描述", () => {
    for (const style of STYLE_PRESETS) {
      expect(STYLE_PROMPTS[style].trim().length).toBeGreaterThan(style.length);
    }
  });
});

describe("imageEndpoint", () => {
  const cases = [
    { name: "无参考图走文生图端点", params: makeParams(), want: IMAGE_GENERATIONS_PATH },
    {
      name: "带参考图走图片编辑端点",
      params: makeParams({ images: ["https://example.com/cat.jpg"] }),
      want: IMAGE_EDITS_PATH,
    },
    {
      name: "空 images 数组仍走文生图端点",
      params: makeParams({ images: [] }),
      want: IMAGE_GENERATIONS_PATH,
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(imageEndpoint(c.params)).toBe(c.want);
    });
  }
});

describe("buildRequestBody", () => {
  const cases = [
    {
      name: "最小参数映射为 H3 文生图请求体",
      params: makeParams(),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "1:1",
        area: "4K",
        n: 1,
        response_format: "url",
      },
    },
    {
      name: "Highspeed、16:9、2K、多张正确透传",
      params: makeParams({
        model: "MiniMax-H3-Image-Highspeed",
        aspectRatio: "16:9",
        area: "2K",
        n: 4,
      }),
      want: {
        model: "MiniMax-H3-Image-Highspeed",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "16:9",
        area: "2K",
        n: 4,
        response_format: "url",
      },
    },
    {
      name: "带风格时将强化风格前置到 prompt",
      params: makeParams({ style: "电影" }),
      want: {
        model: "MiniMax-H3-Image",
        prompt:
          "电影感画面，cinematic, film still, dramatic lighting, movie scene，一只戴帽子的猫",
        aspect_ratio: "1:1",
        area: "4K",
        n: 1,
        response_format: "url",
      },
    },
    {
      name: "空字符串风格不注入",
      params: makeParams({ style: "  " }),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "1:1",
        area: "4K",
        n: 1,
        response_format: "url",
      },
    },
    {
      name: "两步生成： prompt 原样发送并关闭内置增强",
      params: makeParams({
        prompt: "增强后的描述",
        style: "日漫",
        disablePromptEnhanced: true,
      }),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "增强后的描述",
        aspect_ratio: "1:1",
        area: "4K",
        n: 1,
        response_format: "url",
        disable_prompt_enhanced: true,
      },
    },
    {
      name: "带参考图时映射为 images.image_url",
      params: makeParams({
        images: [
          "https://example.com/cat.jpg",
          "data:image/png;base64,QUJDRA==",
        ],
      }),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "1:1",
        area: "4K",
        n: 1,
        response_format: "url",
        images: [
          { image_url: "https://example.com/cat.jpg" },
          { image_url: "data:image/png;base64,QUJDRA==" },
        ],
      },
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(buildRequestBody(c.params)).toEqual(c.want);
    });
  }
});

describe("parseResponse", () => {
  it("全部成功时返回 URL 与用量统计", () => {
    const json = {
      created: 1792308678,
      data: [
        { url: "https://a.com/1.jpg", size: "2720x1536", revised_prompt: "a" },
        { url: "https://a.com/2.jpg", size: "2720x1536", revised_prompt: "b" },
      ],
      output_format: "jpeg",
      usage: { generated_images: 2, total_tokens: 10 },
      request_id: "req-1",
    };
    expect(parseResponse(json)).toEqual({
      imageUrls: ["https://a.com/1.jpg", "https://a.com/2.jpg"],
      successCount: 2,
      failedCount: 0,
    });
  });

  it("部分失败时逐项剔除 error 并以 data 长度算失败数", () => {
    const json = {
      data: [
        { url: "https://a.com/1.jpg" },
        { error: { code: "1027", message: "output image failed content safety check" } },
      ],
      usage: { generated_images: 1 },
    };
    expect(parseResponse(json)).toEqual({
      imageUrls: ["https://a.com/1.jpg"],
      successCount: 1,
      failedCount: 1,
    });
  });

  it("usage 缺失时成功数回退为 URL 数量，计数为字符串时归一化", () => {
    const json = {
      data: [{ url: "https://a.com/1.jpg" }, { url: "https://a.com/2.jpg" }],
      usage: { generated_images: "2" },
    };
    expect(parseResponse(json)).toEqual({
      imageUrls: ["https://a.com/1.jpg", "https://a.com/2.jpg"],
      successCount: 2,
      failedCount: 0,
    });
  });

  const errorCases: { name: string; json: unknown; wantIncludes: string }[] = [
    {
      name: "顶层 error 按括号错误码映射中文",
      json: { error: { type: "rate_limit_error", message: "rate limit exceeded(IPM) (1002)", http_code: "429" } },
      wantIncludes: "限流",
    },
    {
      name: "全部失败时取首张 error 信息",
      json: {
        data: [
          { error: { code: "1027", message: "output image failed content safety check" } },
        ],
      },
      wantIncludes: "敏感",
    },
    {
      name: "空 data 抛错",
      json: { data: [] },
      wantIncludes: "未返回任何图片",
    },
    {
      name: "未知错误码兜底使用原始 message",
      json: { error: { message: "something weird (9999)" } },
      wantIncludes: "something weird",
    },
  ];
  for (const c of errorCases) {
    it(c.name, () => {
      expect(() => parseResponse(c.json)).toThrow(c.wantIncludes);
    });
  }
});

describe("openAIError", () => {
  const cases = [
    { name: "1002 限流", message: "rate limit exceeded(IPM) (1002)", want: "限流" },
    { name: "1004 鉴权失败", message: "login fail (1004)", want: "API Key" },
    { name: "1008 余额不足", message: "insufficient balance (1008)", want: "余额" },
    { name: "1026 输入敏感", message: "input content failed safety check (1026)", want: "敏感" },
    { name: "2013 参数异常", message: "invalid params (2013)", want: "参数" },
    { name: "2053 积分不足", message: "insufficient credits (2053)", want: "积分" },
    { name: "2068 套餐不支持", message: "model not supported (2068)", want: "套餐" },
    { name: "无错误码用原文", message: "internal error", want: "internal error" },
  ];
  for (const c of cases) {
    it(c.name, () => {
      expect(openAIError({ message: c.message }).message).toContain(c.want);
    });
  }

  it("无 message 时给出兜底文案", () => {
    expect(openAIError(undefined).message).toContain("MiniMax");
  });
});

describe("baseRespError", () => {
  it("视频/文本接口沿用：status_code 非 0 映射中文", () => {
    expect(baseRespError({ status_code: 1002, status_msg: "raw" })?.message).toContain("限流");
  });

  it("正常时返回 null", () => {
    expect(baseRespError({ status_code: 0 })).toBeNull();
    expect(baseRespError(undefined)).toBeNull();
  });
});

describe("validateParams", () => {
  const cases: {
    name: string;
    params: GenerationParams;
    wantNull: boolean;
    wantIncludes?: string;
  }[] = [
    { name: "合法参数通过", params: makeParams(), wantNull: true },
    {
      name: "n=10 合法",
      params: makeParams({ n: N_MAX }),
      wantNull: true,
    },
    {
      name: "空 prompt 被拒",
      params: makeParams({ prompt: "   " }),
      wantNull: false,
      wantIncludes: "prompt",
    },
    {
      name: "超过 32000 字符被拒",
      params: makeParams({ prompt: "a".repeat(IMAGE_PROMPT_MAX_LENGTH + 1) }),
      wantNull: false,
      wantIncludes: String(IMAGE_PROMPT_MAX_LENGTH),
    },
    {
      name: "32000 字符通过",
      params: makeParams({ prompt: "a".repeat(IMAGE_PROMPT_MAX_LENGTH) }),
      wantNull: true,
    },
    {
      name: "非法模型被拒",
      params: makeParams({ model: "image-01" as (typeof MODELS)[number] }),
      wantNull: false,
      wantIncludes: "model",
    },
    {
      name: "非法宽高比被拒",
      params: makeParams({
        aspectRatio: "5:4" as (typeof ASPECT_RATIOS)[number],
      }),
      wantNull: false,
      wantIncludes: "aspect_ratio",
    },
    {
      name: "非法面积档位被拒",
      params: makeParams({ area: "8K" as (typeof AREAS)[number] }),
      wantNull: false,
      wantIncludes: "area",
    },
    { name: "n=0 被拒", params: makeParams({ n: 0 }), wantNull: false, wantIncludes: "n" },
    {
      name: "n=11 被拒",
      params: makeParams({ n: 11 }),
      wantNull: false,
      wantIncludes: "n",
    },
    {
      name: "n 非整数被拒",
      params: makeParams({ n: 1.5 }),
      wantNull: false,
      wantIncludes: "n",
    },
    {
      name: "风格超长被拒",
      params: makeParams({ style: "幻".repeat(STYLE_MAX_LENGTH + 1) }),
      wantNull: false,
      wantIncludes: "风格",
    },
    {
      name: "prompt+风格合计超过 32000 被拒",
      params: makeParams({
        prompt: "a".repeat(IMAGE_PROMPT_MAX_LENGTH - 3),
        style: "电影",
      }),
      wantNull: false,
      wantIncludes: String(IMAGE_PROMPT_MAX_LENGTH),
    },
    {
      name: "合法风格描述通过",
      params: makeParams({ style: "国风动漫" }),
      wantNull: true,
    },
    { name: "自定义风格哨兵作为普通文本通过", params: makeParams({ style: CUSTOM_STYLE }), wantNull: true },
    {
      name: "style 为数字被拒（不再抛 TypeError）",
      params: makeParams({ style: 123 as unknown as string }),
      wantNull: false,
      wantIncludes: "风格",
    },
    {
      name: "style 为数组被拒",
      params: makeParams({ style: ["电影"] as unknown as string }),
      wantNull: false,
      wantIncludes: "风格",
    },
    {
      name: "style 为对象被拒",
      params: makeParams({ style: { name: "电影" } as unknown as string }),
      wantNull: false,
      wantIncludes: "风格",
    },
    {
      name: "合法 https 参考图通过",
      params: makeParams({ images: ["https://example.com/cat.jpg"] }),
      wantNull: true,
    },
    {
      name: "合法 jpeg data URL 参考图通过",
      params: makeParams({ images: ["data:image/jpeg;base64,QUJDRA=="] }),
      wantNull: true,
    },
    {
      name: "合法 webp data URL 参考图通过",
      params: makeParams({ images: ["data:image/webp;base64,QUJDRA=="] }),
      wantNull: true,
    },
    {
      name: "非图片 data URL 被拒",
      params: makeParams({ images: ["data:text/html;base64,PGgxPjE8L2gxPg=="] }),
      wantNull: false,
      wantIncludes: "参考图",
    },
    {
      name: "参考图超过 10MB 被拒",
      params: makeParams({
        images: [
          `data:image/jpeg;base64,${"A".repeat(Math.ceil((REFERENCE_MAX_BYTES * 4) / 3) + 4)}`,
        ],
      }),
      wantNull: false,
      wantIncludes: "10MB",
    },
    {
      name: "参考图超过 16 张被拒",
      params: makeParams({
        images: Array.from({ length: 17 }, () => "https://example.com/a.jpg"),
      }),
      wantNull: false,
      wantIncludes: "16",
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const invalid = validateParams(c.params);
      if (c.wantNull) {
        expect(invalid).toBeNull();
      } else {
        expect(invalid).not.toBeNull();
        expect(invalid).toContain(c.wantIncludes);
      }
    });
  }
});

describe("常量关系", () => {
  it("生图 prompt 上限为 32000，面积档位含默认 4K", () => {
    expect(IMAGE_PROMPT_MAX_LENGTH).toBe(32000);
    expect(AREAS).toContain("4K");
  });
});
