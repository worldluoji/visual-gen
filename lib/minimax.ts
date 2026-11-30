export const MINIMAX_BASE_URL = "https://api.minimaxi.com";
export const IMAGE_GENERATIONS_PATH = "/v1/images/generations";
export const IMAGE_EDITS_PATH = "/v1/images/edits";
export const H3_IMAGE_CONTEXT_IR_PATH = "/v1/h3_image_context_ir";

export const MODELS = ["MiniMax-H3-Image", "MiniMax-H3-Image-Highspeed"] as const;
export type Model = (typeof MODELS)[number];
// 单独的 Prompt 增强接口仅支持此模型（Highspeed 传入返回 400）
export const ENHANCE_MODEL: Model = "MiniMax-H3-Image";

export const MODEL_DESCRIPTIONS: Record<Model, string> = {
  "MiniMax-H3-Image": "质量更好",
  "MiniMax-H3-Image-Highspeed": "生成更快",
};

export const ASPECT_RATIOS = [
  "1:1",
  "16:9",
  "4:3",
  "3:2",
  "2:3",
  "3:4",
  "9:16",
] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const AREAS = ["1K", "2K", "4K"] as const;
export type Area = (typeof AREAS)[number];
export const DEFAULT_AREA: Area = "4K";

// H3 生图 prompt 上限（按 Unicode 字符计，不含首尾空白）
export const IMAGE_PROMPT_MAX_LENGTH = 32_000;
export const N_MIN = 1;
export const N_MAX = 10;
// 通用请求超时（视频等旧接口沿用）；生图服务端最长等待 600 秒，单独放宽
export const REQUEST_TIMEOUT_MS = 120_000;
export const IMAGE_TIMEOUT_MS = 600_000;

export const STYLE_PRESETS = [
  "电影",
  "写实",
  "日漫",
  "国风动漫",
  "3D 卡通",
  "水彩",
  "油画",
  "素描",
  "中国水墨",
  "像素艺术",
  "赛博朋克",
  "复古胶片",
  "扁平插画",
  "儿童绘本",
  "浮世绘",
  "概念艺术",
] as const;
export type StylePreset = (typeof STYLE_PRESETS)[number];
// 与 STYLE_PRESETS 按索引一一对应的示例图（由 scripts/gen-style-samples.ts 预生成入库）；
// 改动 STYLE_PRESETS 顺序或内容后需重跑该脚本
export const STYLE_SAMPLE_IMAGES = STYLE_PRESETS.map(
  (_, i) => `/styles/${i}.png`,
);
export const STYLE_MAX_LENGTH = 100;
// 风格选择器中「自定义」选项的哨兵值，提交时改用 customStyle 文本
export const CUSTOM_STYLE = "自定义";

// 预设风格 -> 强化提示词：中文风格名 + 英文锚定词，前置到 prompt 开头。
// 单纯把「画面风格：日漫」这类短标签追加在末尾约束力太弱，模型容易忽略而退化成写实；
// 前置 + 中英双语锚定可显著提升风格遵循度。
export const STYLE_PROMPTS: Record<StylePreset, string> = {
  "电影": "电影感画面，cinematic, film still, dramatic lighting, movie scene",
  "写实": "写实摄影风格，photorealistic, realistic photography, lifelike detail",
  "日漫": "日式动漫风格，Japanese anime style, anime illustration, cel shading, vibrant colors",
  "国风动漫": "中国风动漫风格，Chinese anime style, guofeng animation, oriental fantasy art",
  "3D 卡通": "3D 卡通风格，3D cartoon, Pixar-style render, cute stylized character",
  "水彩": "水彩画风格，watercolor painting, soft color washes, artistic",
  "油画": "油画风格，oil painting, thick brush strokes, canvas texture",
  "素描": "素描风格，pencil sketch, graphite drawing, monochrome line art",
  "中国水墨": "中国水墨画风格，Chinese ink wash painting, sumi-e, minimalist elegant",
  "像素艺术": "像素艺术风格，pixel art, retro 8-bit game, blocky pixels",
  "赛博朋克": "赛博朋克风格，cyberpunk, neon lights, futuristic city, high tech low life",
  "复古胶片": "复古胶片风格，vintage film photography, analog film grain, retro tone",
  "扁平插画": "扁平插画风格，flat vector illustration, clean shapes, minimal design",
  "儿童绘本": "儿童绘本风格，children's book illustration, whimsical, soft pastel colors",
  "浮世绘": "浮世绘风格，ukiyo-e Japanese woodblock print, Edo period, flat colors",
  "概念艺术": "概念艺术风格，concept art, digital matte painting, detailed environment",
};

// H3 参考图上限为 64MiB，前端沿用 10MB 更稳妥（是其合法子集）
export const REFERENCE_MAX_BYTES = 10 * 1024 * 1024;
export const REFERENCE_MAX_COUNT = 16;
const REFERENCE_FILE_RE = /^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/;

const STATUS_CODE_MESSAGES: Record<number, string> = {
  1000: "生成失败，请重试",
  1001: "生成等待超时，请重试",
  1002: "触发限流，请稍后再试",
  1004: "账号鉴权失败，请检查 API Key (MINIMAX_API_KEY) 是否正确",
  1008: "账号余额不足，请充值后重试",
  1026: "图片描述涉及敏感内容，请修改提示词",
  1027: "生成内容涉及敏感信息，请调整描述后重试",
  2013: "传入参数异常，请检查入参",
  2049: "无效的 API Key，请检查 MINIMAX_API_KEY 配置",
  2053: "积分不足，请补充积分后重试",
  2056: "套餐用量已达上限，请稍后再试",
  2067: "套餐额度已用完，且未开启积分自动消耗",
  2068: "当前套餐等级不支持该模型",
};

// H3 错误为 OpenAI 风格：错误码在最末尾括号内，如 "rate limit exceeded(IPM) (1002)"
const ERROR_CODE_RE = /\((\d{4})\)\s*$/;

export interface MiniMaxBaseResp {
  status_code?: number;
  status_msg?: string;
}

/** 旧接口（视频/文本）base_resp.status_code 非 0 时返回中文 Error，正常返回 null */
export function baseRespError(baseResp: MiniMaxBaseResp | undefined): Error | null {
  if (!baseResp || baseResp.status_code === 0) {
    return null;
  }
  const code = baseResp.status_code as number;
  const mapped = STATUS_CODE_MESSAGES[code];
  return new Error(
    mapped ?? `MiniMax 返回错误 (code=${code}): ${baseResp.status_msg ?? "未知错误"}`,
  );
}

/** H3 接口 OpenAI 风格错误对象 -> 中文 Error（错误码从 message 末尾括号提取） */
export function openAIError(
  error: { message?: string; http_code?: string; code?: string | number } | undefined,
): Error {
  const message = error?.message ?? "MiniMax 生图失败";
  const match = ERROR_CODE_RE.exec(message);
  const rawCode = match ? match[1] : error?.code;
  const code = rawCode === undefined ? undefined : Number(rawCode);
  const mapped = code === undefined || !Number.isFinite(code) ? undefined : STATUS_CODE_MESSAGES[code];
  return new Error(mapped ?? message);
}

export interface GenerationParams {
  model: Model;
  prompt: string;
  aspectRatio: AspectRatio;
  area: Area;
  n: number;
  style?: string;
  /** 参考图（HTTP URL 或 Data URL）；为空走文生图，非空走 /v1/images/edits */
  images?: string[];
  /** 两步生成：prompt 已是增强结果，不再注入风格且关闭内置增强 */
  disablePromptEnhanced?: boolean;
}

export function composePrompt(prompt: string, style?: string): string {
  const trimmed = style?.trim();
  if (!trimmed) {
    return prompt;
  }
  const enhanced = STYLE_PROMPTS[trimmed as StylePreset] ?? trimmed;
  return `${enhanced}，${prompt}`;
}

export interface GenerationResult {
  imageUrls: string[];
  successCount: number;
  failedCount: number;
}

export function validateImages(images: string[] | undefined): string | null {
  if (!images || images.length === 0) {
    return null;
  }
  if (images.length > REFERENCE_MAX_COUNT) {
    return `参考图最多 ${REFERENCE_MAX_COUNT} 张，当前 ${images.length} 张`;
  }
  for (const image of images) {
    if (typeof image !== "string" || !REFERENCE_FILE_RE.test(image)) {
      return "参考图必须是 http(s) URL 或 image/jpeg、image/png、image/webp 的 Base64 Data URL";
    }
    const base64Start = image.indexOf("base64,");
    if (base64Start >= 0) {
      const base64Length = image.length - base64Start - "base64,".length;
      const approxBytes = (base64Length * 3) / 4;
      if (approxBytes > REFERENCE_MAX_BYTES) {
        return `参考图不能超过 10MB，当前约 ${(approxBytes / 1024 / 1024).toFixed(1)}MB`;
      }
    }
  }
  return null;
}

export function validateParams(params: GenerationParams): string | null {
  if (typeof params.prompt !== "string" || params.prompt.trim() === "") {
    return "prompt 不能为空";
  }
  if (params.prompt.length > IMAGE_PROMPT_MAX_LENGTH) {
    return `prompt 最长 ${IMAGE_PROMPT_MAX_LENGTH} 字符，当前 ${params.prompt.length}`;
  }
  if (params.style !== undefined && params.style !== null && typeof params.style !== "string") {
    return "风格描述必须是字符串";
  }
  const trimmedStyle = params.style?.trim();
  if (trimmedStyle && trimmedStyle.length > STYLE_MAX_LENGTH) {
    return `风格描述不能超过 ${STYLE_MAX_LENGTH} 字符，当前 ${trimmedStyle.length}`;
  }
  const composed = composePrompt(params.prompt, params.style);
  if (composed.length > IMAGE_PROMPT_MAX_LENGTH) {
    return `描述+风格合计最长 ${IMAGE_PROMPT_MAX_LENGTH} 字符，当前 ${composed.length}`;
  }
  if (!MODELS.includes(params.model)) {
    return `model 必须是 ${MODELS.join(" / ")} 之一`;
  }
  if (!ASPECT_RATIOS.includes(params.aspectRatio)) {
    return `aspect_ratio 必须是 ${ASPECT_RATIOS.join(" / ")} 之一`;
  }
  if (!AREAS.includes(params.area)) {
    return `area 必须是 ${AREAS.join(" / ")} 之一`;
  }
  if (
    !Number.isInteger(params.n) ||
    params.n < N_MIN ||
    params.n > N_MAX
  ) {
    return `n 必须是 ${N_MIN}-${N_MAX} 之间的整数`;
  }
  return validateImages(params.images);
}

export function buildRequestBody(params: GenerationParams): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: params.model,
    prompt: params.disablePromptEnhanced
      ? params.prompt
      : composePrompt(params.prompt, params.style),
    aspect_ratio: params.aspectRatio,
    area: params.area,
    n: params.n,
    response_format: "url",
  };
  if (params.disablePromptEnhanced) {
    body.disable_prompt_enhanced = true;
  }
  if (params.images && params.images.length > 0) {
    body.images = params.images.map((image_url) => ({ image_url }));
  }
  return body;
}

export function imageEndpoint(params: GenerationParams): string {
  return params.images && params.images.length > 0
    ? IMAGE_EDITS_PATH
    : IMAGE_GENERATIONS_PATH;
}

export function parseResponse(json: unknown): GenerationResult {
  const resp = json as {
    data?: { url?: string; error?: { code?: string; message?: string } }[];
    usage?: { generated_images?: number | string };
    error?: { message?: string; http_code?: string };
  };
  if (resp.error) {
    throw openAIError(resp.error);
  }
  if (!Array.isArray(resp.data) || resp.data.length === 0) {
    throw new Error("MiniMax 未返回任何图片");
  }
  // data 恒为 n 项：成功的带 url，失败的只带 error，逐项检查
  const imageUrls = resp.data
    .filter((item) => typeof item.url === "string" && item.url.length > 0)
    .map((item) => item.url as string);
  if (imageUrls.length === 0) {
    const firstError = resp.data.find((item) => item.error?.message)?.error;
    throw openAIError({
      message: firstError?.message ?? "MiniMax 未返回任何图片",
      code: firstError?.code,
    });
  }
  const rawCount = resp.usage?.generated_images;
  const num = Number(rawCount);
  const successCount = Number.isFinite(num) ? num : imageUrls.length;
  return {
    imageUrls,
    successCount,
    failedCount: resp.data.length - imageUrls.length,
  };
}

/** 向 MiniMax 发起请求并解析 JSON 响应；HTTP 非 2xx 抛错 */
export async function requestMiniMax(
  path: string,
  init: RequestInit,
  apiKey: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  const response = await fetch(`${MINIMAX_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) {
    let errorMessage = `MiniMax 接口 HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body?.error?.message) {
        errorMessage = openAIError(body.error).message;
      }
    } catch {
      // 非 JSON 错误体保留 HTTP 状态文案
    }
    throw new Error(errorMessage);
  }
  return response.json();
}

export async function generateImages(
  params: GenerationParams,
  apiKey: string,
): Promise<GenerationResult> {
  const json = await requestMiniMax(
    imageEndpoint(params),
    { method: "POST", body: JSON.stringify(buildRequestBody(params)) },
    apiKey,
    IMAGE_TIMEOUT_MS,
  );
  return parseResponse(json);
}
