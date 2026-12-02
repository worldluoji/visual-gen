"use client";

import { useEffect } from "react";
import type { GeneratedImage } from "@/lib/storage";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CloseIcon,
  CompareIcon,
  DownloadIcon,
  ImageIcon,
  VideoIcon,
} from "@/components/icons";

interface LightboxProps {
  images: GeneratedImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onUseAsReference: (url: string) => void;
  /** 提供则底部显示「生成视频」；仅对已入库的批次传入 */
  onGenerateVideo?: (index: number) => void;
  /** 有参考图时提供，底部显示「对比参考图」 */
  compareBefore?: string | null;
  onCompare?: () => void;
}

export function Lightbox({
  images,
  index,
  onIndexChange,
  onClose,
  onUseAsReference,
  onGenerateVideo,
  compareBefore,
  onCompare,
}: LightboxProps) {
  const total = images.length;

  function prev() {
    onIndexChange((index - 1 + total) % total);
  }

  function next() {
    onIndexChange((index + 1) % total);
  }

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft") {
        prev();
      } else if (e.key === "ArrowRight") {
        next();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  const image = images[index];
  const fileName = image.localUrl.split("/").pop();

  return (
    <div
      className="modal-backdrop flex-col gap-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
    >
      <div
        className="lightbox-stage"
        onClick={(e) => e.stopPropagation()}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={prev}
            aria-label="上一张"
            className="lightbox-nav"
          >
            <ArrowLeftIcon />
          </button>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.localUrl}
          alt={`预览 ${index + 1}`}
          className="max-h-[76dvh] max-w-[90vw] rounded-xl object-contain shadow-lg"
        />
        {total > 1 && (
          <button
            type="button"
            onClick={next}
            aria-label="下一张"
            className="lightbox-nav"
          >
            <ArrowRightIcon />
          </button>
        )}
      </div>

      <div
        className="flex max-w-[92vw] flex-wrap items-center justify-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="badge badge-neutral">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={() => onUseAsReference(image.localUrl)}
          className="btn btn-secondary btn-sm"
        >
          <ImageIcon /> 作为参考图
        </button>
        {compareBefore && onCompare && (
          <button
            type="button"
            onClick={onCompare}
            className="btn btn-secondary btn-sm"
          >
            <CompareIcon /> 对比参考图
          </button>
        )}
        {onGenerateVideo && (
          <button
            type="button"
            onClick={() => onGenerateVideo(index)}
            className="btn btn-secondary btn-sm"
          >
            <VideoIcon /> 生成视频
          </button>
        )}
        <a
          href={image.localUrl}
          download={fileName}
          className="btn btn-secondary btn-sm"
        >
          <DownloadIcon /> 下载
        </a>
        <button
          type="button"
          onClick={onClose}
          className="btn btn-ghost btn-sm text-zinc-300"
        >
          <CloseIcon /> 关闭
        </button>
      </div>
      <span className="text-[0.7rem] text-zinc-500" onClick={(e) => e.stopPropagation()}>
        ← / → 切换 · ESC 关闭
      </span>
    </div>
  );
}
