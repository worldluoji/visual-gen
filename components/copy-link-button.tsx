"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, LinkIcon } from "./icons";

type CopyState = "idle" | "done" | "error";

/** 复制当前站点的分享链接，带即时反馈与失败兜底提示 */
export function CopyLinkButton({
  path,
  label = "复制分享链接",
}: {
  path: string;
  label?: string;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  async function copy() {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setState("done");
    } catch {
      setState("error");
    }
    timer.current = setTimeout(() => setState("idle"), 2200);
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="btn btn-secondary btn-sm"
      aria-live="polite"
    >
      {state === "done" ? (
        <CheckIcon style={{ color: "var(--success)" }} />
      ) : state === "error" ? (
        <LinkIcon />
      ) : (
        <CopyIcon />
      )}
      {state === "done"
        ? "已复制"
        : state === "error"
          ? "复制失败，请手动复制地址"
          : label}
    </button>
  );
}
