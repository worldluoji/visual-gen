"use client";

import { useState } from "react";
import { downloadMeme } from "@/lib/pet-caption";
import { DownloadIcon, SpinnerIcon } from "@/components/icons";

export function MemeCard({
  src,
  caption,
  fileName,
}: {
  src: string;
  caption: string;
  fileName: string;
}) {
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setError("");
    setDownloading(true);
    try {
      await downloadMeme(src, caption, fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "下载失败");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="media-frame media-zoom">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={caption} className="aspect-square w-full object-cover" />
        <span className="media-scrim" />
        <span
          className="absolute inset-x-2 bottom-3 truncate text-center text-sm font-bold text-white"
          style={{
            textShadow:
              "0 2px 4px #000, 1px 0 3px #000, -1px 0 3px #000, 0 -1px 3px #000",
          }}
        >
          {caption}
        </span>
      </div>
      <button
        type="button"
        onClick={() => void download()}
        disabled={downloading}
        className="btn btn-secondary btn-sm w-fit"
      >
        {downloading ? <SpinnerIcon className="spin-slow" /> : <DownloadIcon />}
        {downloading ? "下载中…" : "下载表情包"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
