import { describe, expect, it } from "vitest";
import {
  ASPECT_RATIOS,
  IMAGE_PROMPT_MAX_LENGTH,
  REFERENCE_MAX_BYTES,
} from "./minimax";
import {
  buildEnhanceRequest,
  parseEnhanceResponse,
  validateEnhanceParams,
  type EnhanceParams,
} from "./enhance";

function makeParams(overrides: Partial<EnhanceParams> = {}): EnhanceParams {
  return {
    prompt: "一只戴帽子的猫",
    aspectRatio: "1:1",
    ...overrides,
  };
}

describe("buildEnhanceRequest", () => {
  const cases: {
    name: string;
    params: EnhanceParams;
    want: Record<string, unknown>;
  }[] = [
    {
      name: "文生图增强：固定模型、传入当前宽高比、不传参考图",
      params: makeParams(),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "1:1",
      },
    },
    {
      name: "图生图增强：参考图映射为 images.image_url",
      params: makeParams({
        aspectRatio: "16:9",
        images: ["https://example.com/cat.jpg", "data:image/png;base64,QUJDRA=="],
      }),
      want: {
        model: "MiniMax-H3-Image",
        prompt: "一只戴帽子的猫",
        aspect_ratio: "16:9",
        images: [
          { image_url: "https://example.com/cat.jpg" },
          { image_url: "data:image/png;base64,QUJDRA==" },
        ],
      },
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(buildEnhanceRequest(c.params)).toEqual(c.want);
    });
  }
});

describe("parseEnhanceResponse", () => {
  it("返回增强后的 prompt", () => {
    const json = {
      created: 1794023743,
      revised_prompt: "一只橘色虎斑猫慵懒地趴在窗台上晒太阳，暖色调，胶片质感",
      usage: { total_tokens: 3489, input_tokens: 3489 },
      request_id: "req-1",
    };
    expect(parseEnhanceResponse(json)).toBe(json.revised_prompt);
  });

  const errorCases: { name: string; json: unknown; wantIncludes: string }[] = [
    {
      name: "顶层 error 按错误码映射中文",
      json: { error: { message: "rate limit exceeded(RPM) (1002)", http_code: "429" } },
      wantIncludes: "限流",
    },
    {
      name: "增强结果敏感（1026）映射为中文",
      json: { error: { message: "input content failed safety check: revised_prompt (1026)", http_code: "422" } },
      wantIncludes: "敏感",
    },
    {
      name: "缺少 revised_prompt 抛错",
      json: { created: 1 },
      wantIncludes: "未返回增强结果",
    },
    {
      name: "空 revised_prompt 抛错",
      json: { revised_prompt: "   " },
      wantIncludes: "未返回增强结果",
    },
    {
      name: "超长结果抛错",
      json: { revised_prompt: "猫".repeat(IMAGE_PROMPT_MAX_LENGTH + 1) },
      wantIncludes: String(IMAGE_PROMPT_MAX_LENGTH),
    },
  ];
  for (const c of errorCases) {
    it(c.name, () => {
      expect(() => parseEnhanceResponse(c.json)).toThrow(c.wantIncludes);
    });
  }
});

describe("validateEnhanceParams", () => {
  const cases: {
    name: string;
    params: EnhanceParams;
    wantNull: boolean;
    wantIncludes?: string;
  }[] = [
    { name: "合法参数通过", params: makeParams(), wantNull: true },
    {
      name: "空 prompt 被拒",
      params: makeParams({ prompt: "   " }),
      wantNull: false,
      wantIncludes: "prompt",
    },
    {
      name: "超长 prompt 被拒",
      params: makeParams({ prompt: "a".repeat(IMAGE_PROMPT_MAX_LENGTH + 1) }),
      wantNull: false,
      wantIncludes: String(IMAGE_PROMPT_MAX_LENGTH),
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
      name: "合法参考图通过",
      params: makeParams({ images: ["https://example.com/cat.jpg"] }),
      wantNull: true,
    },
    {
      name: "非图片参考图被拒",
      params: makeParams({ images: ["data:text/html;base64,PGgxPjE8L2gxPg=="] }),
      wantNull: false,
      wantIncludes: "参考图",
    },
    {
      name: "超过 16 张参考图被拒",
      params: makeParams({
        images: Array.from({ length: 17 }, () => "https://example.com/a.jpg"),
      }),
      wantNull: false,
      wantIncludes: "16",
    },
    {
      name: "超过 10MB 参考图被拒",
      params: makeParams({
        images: [
          `data:image/jpeg;base64,${"A".repeat(Math.ceil((REFERENCE_MAX_BYTES * 4) / 3) + 4)}`,
        ],
      }),
      wantNull: false,
      wantIncludes: "10MB",
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const invalid = validateEnhanceParams(c.params);
      if (c.wantNull) {
        expect(invalid).toBeNull();
      } else {
        expect(invalid).not.toBeNull();
        expect(invalid).toContain(c.wantIncludes);
      }
    });
  }
});
