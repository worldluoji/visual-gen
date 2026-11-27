import {
  ASPECT_RATIOS,
  ENHANCE_MODEL,
  H3_IMAGE_CONTEXT_IR_PATH,
  IMAGE_PROMPT_MAX_LENGTH,
  IMAGE_TIMEOUT_MS,
  openAIError,
  requestMiniMax,
  validateImages,
  type AspectRatio,
} from "./minimax";

export interface EnhanceParams {
  /** 已经拼好风格的 prompt（两步生成时直接作为最终 prompt 使用） */
  prompt: string;
  aspectRatio: AspectRatio;
  /** 参考图：传入时按图片编辑增强，否则按文生图增强 */
  images?: string[];
}

export function validateEnhanceParams(params: EnhanceParams): string | null {
  if (typeof params.prompt !== "string" || params.prompt.trim() === "") {
    return "prompt 不能为空";
  }
  if (params.prompt.length > IMAGE_PROMPT_MAX_LENGTH) {
    return `prompt 最长 ${IMAGE_PROMPT_MAX_LENGTH} 字符，当前 ${params.prompt.length}`;
  }
  if (!ASPECT_RATIOS.includes(params.aspectRatio)) {
    return `aspect_ratio 必须是 ${ASPECT_RATIOS.join(" / ")} 之一`;
  }
  return validateImages(params.images);
}

export function buildEnhanceRequest(params: EnhanceParams): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: ENHANCE_MODEL,
    prompt: params.prompt,
    // 传入当前宽高比：不覆盖用户选择，响应也不会返回 aspect_ratio
    aspect_ratio: params.aspectRatio,
  };
  if (params.images && params.images.length > 0) {
    body.images = params.images.map((image_url) => ({ image_url }));
  }
  return body;
}

export function parseEnhanceResponse(json: unknown): string {
  const resp = json as {
    revised_prompt?: string;
    error?: { message?: string; http_code?: string };
  };
  if (resp.error) {
    throw openAIError(resp.error);
  }
  const revised = resp.revised_prompt;
  if (typeof revised !== "string" || revised.trim() === "") {
    throw new Error("MiniMax 未返回增强结果");
  }
  if (revised.length > IMAGE_PROMPT_MAX_LENGTH) {
    throw new Error(`增强结果超过 ${IMAGE_PROMPT_MAX_LENGTH} 字符，请缩短描述后重试`);
  }
  return revised;
}

export async function enhancePrompt(
  params: EnhanceParams,
  apiKey: string,
): Promise<string> {
  const json = await requestMiniMax(
    H3_IMAGE_CONTEXT_IR_PATH,
    { method: "POST", body: JSON.stringify(buildEnhanceRequest(params)) },
    apiKey,
    IMAGE_TIMEOUT_MS,
  );
  return parseEnhanceResponse(json);
}
