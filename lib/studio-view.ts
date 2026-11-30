import type { HistoryEntry } from "./storage";

/** 刚提交的几秒内文案停在「提交中」，超过则切到「生成中」 */
export const WAITING_STAGE_SEC = 8;

export type WaitingStage = "submitting" | "generating";

export interface HistoryFilter {
  query: string;
  pinnedOnly: boolean;
}

/** 历史检索：prompt 关键字（忽略大小写与首尾空白）+ 仅看收藏，均不修改原数组顺序 */
export function filterHistory(
  entries: readonly HistoryEntry[],
  filter: HistoryFilter,
): HistoryEntry[] {
  const query = filter.query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter.pinnedOnly && !entry.pinned) {
      return false;
    }
    return query === "" || entry.prompt.toLowerCase().includes(query);
  });
}

/**
 * 决定生成后「最近一次请求」的新值。
 * 重试失败张数时必须保留原请求，否则之后的「再创作一批」会错误地沿用失败数作为数量。
 */
export function resolveLastRequest<T>(
  current: T | null,
  next: T,
  keepCurrent: boolean,
): T {
  return keepCurrent && current !== null ? current : next;
}

export function waitingStage(elapsedSec: number): WaitingStage {
  return elapsedSec < WAITING_STAGE_SEC ? "submitting" : "generating";
}
