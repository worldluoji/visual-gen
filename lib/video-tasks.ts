import type { GeneratedImage, HistoryEntry } from "./storage";
import type { VideoSubmitRequest } from "./video-types";

export interface VideoTask {
  phase: "submitting" | "generating" | "done" | "error";
  historyId: string;
  imageIndex: number;
  taskId?: string;
  startedAt?: number;
  videoUrl?: string;
  error?: string;
  /** 提交时的弹窗参数，失败后就地重试复用 */
  req?: VideoSubmitRequest;
}

/** 视频任务以「历史条目:图片序号」为键，刷新后可从历史播种恢复 */
export function videoKey(historyId: string, imageIndex: number): string {
  return `${historyId}:${imageIndex}`;
}

/**
 * 历史里的 pendingVideo 与本机交互状态的并集。
 * 本机状态优先，因此刷新后能恢复轮询，而本机的 done/error 不被覆盖。
 * 注意：重生成时图片可能同时有旧 videoUrl 和新的 pendingVideo，仍应恢复轮询。
 */
export function deriveActiveVideoTasks(
  history: readonly HistoryEntry[],
  local: Readonly<Record<string, VideoTask>>,
): Record<string, VideoTask> {
  const derived: Record<string, VideoTask> = {};
  for (const entry of history) {
    entry.images.forEach((image: GeneratedImage, index: number) => {
      if (!image.pendingVideo) {
        return;
      }
      derived[videoKey(entry.id, index)] = {
        phase: "generating",
        historyId: entry.id,
        imageIndex: index,
        taskId: image.pendingVideo.taskId,
        startedAt: image.pendingVideo.startedAt,
      };
    });
  }
  return { ...derived, ...local };
}
