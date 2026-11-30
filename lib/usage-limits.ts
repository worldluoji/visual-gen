// 浏览器与服务端共享的额度常量与视图纯函数（不含 node 依赖）
export const MAX_IMAGES_PER_DAY = 200;
export const MAX_VIDEOS_PER_DAY = 30;
// 同时打到上游的生成请求数上限，防误触连点（非鉴权，仅防滥用）
export const MAX_CONCURRENT_GENERATIONS = 2;

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** 距本地时区次日零点的倒计时：超过 1 小时显示 HH:MM，否则显示 MM:SS */
export function resetCountdown(now: Date = new Date()): string {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  const totalSec = Math.max(
    0,
    Math.ceil((nextMidnight.getTime() - now.getTime()) / 1000),
  );
  const hours = Math.floor(totalSec / (SECONDS_PER_MINUTE * MINUTES_PER_HOUR));
  const minutes = Math.floor(totalSec / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR;
  const seconds = totalSec % SECONDS_PER_MINUTE;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}
