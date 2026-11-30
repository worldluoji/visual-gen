import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import {
  ASPECT_RATIOS,
  IMAGE_PROMPT_MAX_LENGTH,
  type AspectRatio,
} from "@/lib/minimax";
import {
  enhancePrompt,
  validateEnhanceParams,
  type EnhanceParams,
} from "@/lib/enhance";
import { isLocalGeneratedPath, localReferenceToDataUrl } from "@/lib/storage";
import { recordUsage } from "@/lib/usage";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是合法 JSON" }, { status: 400 });
  }

  if (!isJsonObject(body)) {
    return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
  }
  const raw = body as {
    prompt?: unknown;
    aspectRatio?: unknown;
    images?: unknown;
  };
  if (typeof raw.prompt !== "string" || raw.prompt.trim() === "") {
    return NextResponse.json({ error: "prompt 不能为空" }, { status: 400 });
  }
  if (raw.prompt.length > IMAGE_PROMPT_MAX_LENGTH) {
    return NextResponse.json(
      {
        error: `prompt 最长 ${IMAGE_PROMPT_MAX_LENGTH} 字符，当前 ${raw.prompt.length}`,
      },
      { status: 400 },
    );
  }
  if (
    typeof raw.aspectRatio !== "string" ||
    !(ASPECT_RATIOS as readonly string[]).includes(raw.aspectRatio)
  ) {
    return NextResponse.json(
      { error: `aspect_ratio 必须是 ${ASPECT_RATIOS.join(" / ")} 之一` },
      { status: 400 },
    );
  }

  let images: string[] | undefined;
  if (raw.images !== undefined) {
    if (
      !Array.isArray(raw.images) ||
      raw.images.some((value) => typeof value !== "string")
    ) {
      return NextResponse.json(
        { error: "参考图必须是字符串数组" },
        { status: 400 },
      );
    }
    images = raw.images as string[];
  }

  // 本系统生成的图片服务端无法被上游访问，转 Base64 Data URL
  try {
    if (images) {
      images = await Promise.all(
        images.map(async (image) =>
          isLocalGeneratedPath(image)
            ? await localReferenceToDataUrl(image)
            : image,
        ),
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "参考图解析失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const params: EnhanceParams = {
    prompt: raw.prompt,
    aspectRatio: raw.aspectRatio as AspectRatio,
    ...(images ? { images } : {}),
  };
  const invalid = validateEnhanceParams(params);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "服务端未配置 MINIMAX_API_KEY，请在 .env.local 中填写" },
      { status: 500 },
    );
  }

  try {
    const revised = await enhancePrompt(params, apiKey);
    await recordUsage("polishes", 1);
    return NextResponse.json({ prompt: revised });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "调用 MiniMax 接口发生未知错误";
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return NextResponse.json(
      { error: isTimeout ? "增强超时，请稍后重试" : message },
      { status: 502 },
    );
  }
}
