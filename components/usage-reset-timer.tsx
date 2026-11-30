"use client";

import { useEffect, useState } from "react";
import { resetCountdown } from "@/lib/usage-limits";

/** 独立组件承载每秒刷新，避免整页重渲染；延后首帧取值以规避 hydration 时间差 */
export function UsageResetTimer() {
  const [text, setText] = useState("");

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setText(resetCountdown());
      }
    });
    const timer = setInterval(() => setText(resetCountdown()), 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return <span>距重置 {text || "--:--"}</span>;
}
