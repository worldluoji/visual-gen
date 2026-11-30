"use client";

import { DownloadIcon } from "./icons";

/** 分享页逐个触发浏览器下载（零依赖；浏览器可能提示「允许多个文件下载」） */
export function DownloadAllButton({
  urls,
  label = "下载全部",
}: {
  urls: (string | undefined)[];
  label?: string;
}) {
  const valid = urls.filter((url): url is string => Boolean(url));
  if (valid.length === 0) {
    return null;
  }

  function downloadAll() {
    valid.forEach((url, i) => {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = url.split("/").pop() ?? `media-${i + 1}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    });
  }

  return (
    <button type="button" onClick={downloadAll} className="btn btn-secondary btn-sm">
      <DownloadIcon /> {label}（{valid.length}）
    </button>
  );
}
