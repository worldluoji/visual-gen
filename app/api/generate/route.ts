import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import {
  generateImages,
  validateParams,
  type GenerationParams,
} from "@/lib/minimax";
import {
  appendHistory,
  isLocalGeneratedPath,
  localReferenceToDataUrl,
  resolveHistoryReferences,
  saveGeneratedFile,
  toLocalImageName,
  type GeneratedImage,
  type HistoryEntry,
} from "@/lib/storage";
import {
  MAX_CONCURRENT_GENERATIONS,
  MAX_IMAGES_PER_DAY,
  overQuota,
  readToday,
  recordUsage,
} from "@/lib/usage";

// 模块级并发计数：单实例内存态，防误触连点而非刻意限流
let inflight = 0;

async function resolveImages(
  params: GenerationParams,
): Promise<GenerationParams> {
  if (!params.images || params.images.length === 0) {
    return params;
  }
  const resolved = await Promise.all(
    params.images.map(async (image) =>
      isLocalGeneratedPath(image) ? await localReferenceToDataUrl(image) : image,
    ),
  );
  return { ...params, images: resolved };
}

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
  const rawParams = body as Partial<GenerationParams>;
  let params: GenerationParams;
  try {
    params = await resolveImages(rawParams as GenerationParams);
  } catch (err) {
    const message = err instanceof Error ? err.message : "参考图解析失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const invalid = validateParams(params);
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

  if (inflight >= MAX_CONCURRENT_GENERATIONS) {
    return NextResponse.json(
      { error: "当前使用人数较多，请稍后再试" },
      { status: 429 },
    );
  }
  // 先占住槽位再 await，避免并发请求同时通过检查后一起超限
  inflight++;
  let usage;
  try {
    usage = await readToday();
  } catch (err) {
    inflight--;
    throw err;
  }
  if (overQuota(usage.images, params.n, MAX_IMAGES_PER_DAY)) {
    inflight--;
    return NextResponse.json(
      { error: `今日图片额度已用完（${MAX_IMAGES_PER_DAY} 张），明天再来吧` },
      { status: 429 },
    );
  }

  try {
    const result = await generateImages(params, apiKey);

    // 上游 URL 仅 24h 有效，逐张落盘；单张失败回退远端 URL，不阻断整批
    const timestamp = Date.now();
    const images: GeneratedImage[] = await Promise.all(
      result.imageUrls.map(async (remoteUrl, i) => {
        const fileName = toLocalImageName(remoteUrl, i + 1, timestamp);
        const saved = await saveGeneratedFile(remoteUrl, fileName);
        return {
          localUrl: saved ? `/generated/${fileName}` : remoteUrl,
          remoteUrl,
        };
      }),
    );

    // 参考图入库用原始入参（本地路径直接保留；上传的 Data URL 逐张落盘）；
    // 失败不阻断，仅丢参考图记录；保留旧单图字段以兼容既有 UI 与历史记录
    const rawRefs = Array.isArray(rawParams.images)
      ? rawParams.images.filter(
          (image): image is string => typeof image === "string" && image !== "",
        )
      : [];
    let referenceImages: string[] = [];
    try {
      referenceImages = await resolveHistoryReferences(rawRefs, timestamp);
    } catch (err) {
      console.warn("参考图入库失败，跳过", err);
    }

    const entry: HistoryEntry = {
      id: crypto.randomUUID(),
      createdAt: timestamp,
      prompt: params.prompt,
      ...(params.style ? { style: params.style } : {}),
      model: params.model,
      aspectRatio: params.aspectRatio,
      area: params.area,
      n: params.n,
      images,
      failedCount: result.failedCount,
      ...(referenceImages.length > 0
        ? {
            referenceImages,
            referenceImage: referenceImages[0],
          }
        : {}),
    };
    await appendHistory(entry);
    await recordUsage("images", result.successCount);

    return NextResponse.json({
      images,
      successCount: result.successCount,
      failedCount: result.failedCount,
      historyId: entry.id,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "调用 MiniMax 接口发生未知错误";
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return NextResponse.json(
      { error: isTimeout ? "生成超时，请稍后重试" : message },
      { status: 502 },
    );
  } finally {
    inflight--;
  }
}
