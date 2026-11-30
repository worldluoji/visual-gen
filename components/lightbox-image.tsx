"use client";

import { useEffect, useState } from "react";
import { CloseIcon, DownloadIcon } from "./icons";

/** 可点击放大的图片：点击/ESC/点击背景关闭，支持下载原图 */
export function LightboxImage({
  src,
  alt,
  className = "",
  caption,
  fileName,
}: {
  src: string;
  alt: string;
  className?: string;
  caption?: string;
  fileName?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const downloadName = fileName ?? src.split("/").pop() ?? "image.png";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`放大查看：${alt}`}
        className={`media-frame media-zoom ${className}`}
      >
        {/* 本地落盘图与 Data URL，无需 Next 图片优化管线 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="h-full w-full object-cover" />
      </button>

      {open && (
        <div
          className="modal-backdrop flex-col gap-3"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-5xl flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭预览"
                className="btn-icon"
              >
                <CloseIcon />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              className="max-h-[76dvh] max-w-full rounded-xl object-contain shadow-lg"
            />
            <div className="flex w-full flex-wrap items-center justify-between gap-3 text-sm text-zinc-300">
              <span>{caption ?? alt}</span>
              <a
                href={src}
                download={downloadName}
                className="btn btn-secondary btn-sm"
              >
                <DownloadIcon />
                下载原图
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
