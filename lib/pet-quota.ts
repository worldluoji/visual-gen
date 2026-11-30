import {
  MAX_CONCURRENT_GENERATIONS,
  MAX_IMAGES_PER_DAY,
  MAX_VIDEOS_PER_DAY,
  overQuota,
  readToday,
} from "./usage";

// 与现有生成接口同口径的轻量防误触：模块级并发计数 + 每日额度
let inflight = 0;

type PetQuotaResult =
  | { ok: true; apiKey: string }
  | { ok: false; message: string; status: number };

export async function acquirePetQuota(
  kind: "images" | "videos",
  count: number,
): Promise<PetQuotaResult> {
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      message: "服务端未配置 MINIMAX_API_KEY，请在 .env.local 中填写",
      status: 500,
    };
  }
  if (inflight >= MAX_CONCURRENT_GENERATIONS) {
    return { ok: false, message: "当前使用人数较多，请稍后再试", status: 429 };
  }
  // 先同步占槽再 await，否则同一 tick 的并发请求都能通过上面的检查而一起超限
  inflight++;
  let usage;
  try {
    usage = await readToday();
  } catch (err) {
    inflight--;
    throw err;
  }
  if (kind === "images" && overQuota(usage.images, count, MAX_IMAGES_PER_DAY)) {
    inflight--;
    return {
      ok: false,
      message: `今日图片额度已用完（${MAX_IMAGES_PER_DAY} 张），明天再来吧`,
      status: 429,
    };
  }
  if (kind === "videos" && overQuota(usage.videos, count, MAX_VIDEOS_PER_DAY)) {
    inflight--;
    return {
      ok: false,
      message: `今日视频额度已用完（${MAX_VIDEOS_PER_DAY} 个），明天再来吧`,
      status: 429,
    };
  }
  return { ok: true, apiKey };
}

export function releasePetQuota(): void {
  inflight--;
}

export function petUpstreamError(err: unknown, fallback: string): {
  message: string;
  status: number;
} {
  const isTimeout =
    err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError");
  return {
    message:
      err instanceof Error
        ? isTimeout
          ? "请求 MiniMax 超时，请稍后重试"
          : err.message
        : fallback,
    status: 502,
  };
}
