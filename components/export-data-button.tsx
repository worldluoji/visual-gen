"use client";

import { useState } from "react";
import { DownloadIcon, SpinnerIcon } from "./icons";

/** 把现有 JSON 接口的数据导出为本地文件（备份/迁移用，不涉及服务端改造） */
export function ExportDataButton({
  apiPath,
  fileName,
  label = "导出数据",
}: {
  apiPath: string;
  fileName: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportData() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(apiPath);
      if (!res.ok) {
        throw new Error(`导出失败 (HTTP ${res.status})`);
      }
      const data: unknown = await res.json();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      // 下载由浏览器异步处理，立即 revoke 在部分浏览器会导致文件为空
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "导出失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => void exportData()}
        disabled={busy}
        className="btn btn-secondary btn-sm"
      >
        {busy ? <SpinnerIcon className="spin-slow" /> : <DownloadIcon />}
        {busy ? "导出中…" : label}
      </button>
      {error && (
        <span className="text-xs text-danger" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
