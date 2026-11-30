"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import {
  RESOLUTIONS_BY_DURATION,
  VIDEO_DURATIONS,
  VIDEO_FRAME_MAX_BYTES,
  VIDEO_FRAME_TYPES,
  VIDEO_PROMPT_MAX_LENGTH,
  VIDEO_RESOLUTIONS,
  type VideoDuration,
  type VideoResolution,
} from "@/lib/video";
import {
  parseVideoPrefs,
  storageGet,
  storageSet,
  VIDEO_PREFS_KEY,
} from "@/lib/prefs";
import {
  CloseIcon,
  FilmIcon,
  ImageIcon,
  SpinnerIcon,
  UploadIcon,
  VideoIcon,
} from "@/components/icons";

export interface VideoSubmitRequest {
  prompt: string;
  duration: VideoDuration;
  resolution: VideoResolution;
  /** 空字符串表示不提供尾帧；本地上传为 Data URL，同批图为 /generated/ 路径 */
  lastFrameImage: string;
}

interface VideoDialogProps {
  initialPrompt: string;
  submitting: boolean;
  error: string | null;
  /** 同批次其他图片的本地路径，可选作尾帧 */
  otherImages: string[];
  /** 续生模式：上一段视频尾帧的 Data URL，将作为新视频首帧 */
  continuationFrame?: string;
  onClose: () => void;
  onSubmit: (req: VideoSubmitRequest) => void;
}

export function VideoDialog({
  initialPrompt,
  submitting,
  error,
  otherImages,
  continuationFrame,
  onClose,
  onSubmit,
}: VideoDialogProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  // 弹窗仅在客户端交互后挂载，无 hydration 问题，可直接惰性读偏好
  const [savedPrefs] = useState(() => parseVideoPrefs(storageGet(VIDEO_PREFS_KEY)));
  const [duration, setDuration] = useState<VideoDuration>(savedPrefs.duration);
  const [resolution, setResolution] = useState<VideoResolution>(savedPrefs.resolution);
  const [lastFrameImage, setLastFrameImage] = useState("");
  const [lastFrameError, setLastFrameError] = useState<string | null>(null);

  useEffect(() => {
    storageSet(VIDEO_PREFS_KEY, JSON.stringify({ duration, resolution }));
  }, [duration, resolution]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const allowedResolutions = RESOLUTIONS_BY_DURATION[duration];

  function handleLastFrameFile(e: ChangeEvent<HTMLInputElement>) {
    setLastFrameError(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      return;
    }
    if (!VIDEO_FRAME_TYPES.includes(file.type)) {
      setLastFrameError("尾帧仅支持 JPG / PNG / WebP 格式");
      return;
    }
    if (file.size > VIDEO_FRAME_MAX_BYTES) {
      setLastFrameError("尾帧图片不能超过 20MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLastFrameImage(reader.result as string);
    reader.onerror = () => setLastFrameError("读取尾帧图片失败，请重试");
    reader.readAsDataURL(file);
  }

  function handleDurationChange(next: VideoDuration) {
    setDuration(next);
    if (!RESOLUTIONS_BY_DURATION[next].includes(resolution)) {
      setResolution(RESOLUTIONS_BY_DURATION[next][0]);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="生成视频"
    >
      <div className="modal flex flex-col gap-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="eyebrow">Video Generation</span>
            <h2 className="text-lg font-semibold tracking-tight">生成视频</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon"
            aria-label="关闭"
          >
            <CloseIcon />
          </button>
        </div>

        {continuationFrame && (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-accent-soft p-2">
            <div className="media-frame h-16 w-16 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={continuationFrame} alt="上一段视频的最后一帧" />
            </div>
            <span className="text-sm text-soft">
              新视频将从上一段的最后一帧继续生成
            </span>
          </div>
        )}

        <div className="flex flex-col">
          <label htmlFor="video-prompt" className="field-label">
            画面描述
          </label>
          <textarea
            id="video-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={VIDEO_PROMPT_MAX_LENGTH}
            rows={4}
            placeholder={
              continuationFrame
                ? "描述画面如何继续运动，例如：镜头继续推近，角色转过身离开"
                : "描述画面如何运动，例如：镜头缓缓推近，猫眨了眨眼，雨丝飘落"
            }
            className="field"
          />
          <span className="char-count mt-1 text-right">
            {prompt.length} / {VIDEO_PROMPT_MAX_LENGTH}
          </span>
        </div>

        <div className="field-row">
          <label className="flex flex-col gap-2 text-sm text-soft">
            时长
            <select
              value={duration}
              onChange={(e) => handleDurationChange(Number(e.target.value) as VideoDuration)}
              className="field"
            >
              {VIDEO_DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d} 秒
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2 text-sm text-soft">
            分辨率
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as VideoResolution)}
              className="field"
            >
              {VIDEO_RESOLUTIONS.map((r) => (
                <option
                  key={r}
                  value={r}
                  disabled={!allowedResolutions.includes(r)}
                >
                  {r}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-3">
          <span className="field-label !mb-0 flex items-center gap-2">
            <ImageIcon /> 尾帧（可选，视频将从首帧渐变到尾帧）
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {lastFrameImage ? (
              <div className="relative">
                {/* 同批图为本地路径，上传图为 Data URL，统一用 img 预览 */}
                <div className="media-frame h-16 w-16">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={lastFrameImage} alt="已选尾帧" />
                </div>
                <button
                  type="button"
                  onClick={() => setLastFrameImage("")}
                  aria-label="清除尾帧"
                  className="thumb-remove"
                >
                  <CloseIcon style={{ fontSize: "0.85rem" }} />
                </button>
              </div>
            ) : (
              <>
                {otherImages.map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setLastFrameImage(src)}
                    className="media-frame media-zoom h-16 w-16"
                    aria-label="选用该图作尾帧"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" />
                  </button>
                ))}
                <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-xs text-muted transition-colors hover:border-accent hover:text-accent">
                  <UploadIcon />
                  上传
                  <input
                    type="file"
                    accept={VIDEO_FRAME_TYPES.join(",")}
                    onChange={handleLastFrameFile}
                    className="hidden"
                  />
                </label>
              </>
            )}
          </div>
          {lastFrameError && (
            <p className="text-xs text-danger" role="alert">{lastFrameError}</p>
          )}
        </div>

        <p className="field-hint flex items-center gap-2">
          <FilmIcon />
          {allowedResolutions.length < VIDEO_RESOLUTIONS.length
            ? `${duration} 秒视频仅支持 ${allowedResolutions.join(" / ")}`
            : `时长 ${VIDEO_DURATIONS.join(" / ")} 秒；生成约需几分钟`}
        </p>

        {error && (
          <p className="toast toast-error text-sm" role="alert">{error}</p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onSubmit({ prompt, duration, resolution, lastFrameImage })}
            className="btn btn-primary"
          >
            {submitting ? <SpinnerIcon className="spin-slow" /> : <VideoIcon />}
            {submitting ? "提交中…" : "开始生成"}
          </button>
        </div>
      </div>
    </div>
  );
}
