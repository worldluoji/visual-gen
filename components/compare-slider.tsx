"use client";

import { useState } from "react";

/**
 * 零依赖前后对比滑块：底层为结果图，上层按百分比裁切参考图。
 * 透明 range 覆盖整图，鼠标拖动与键盘方向键均可用。
 */
export function CompareSlider({
  before,
  after,
  alt = "生成结果对比",
}: {
  before: string;
  after: string;
  alt?: string;
}) {
  const [percent, setPercent] = useState(50);

  return (
    <div className="relative w-full overflow-hidden rounded-xl bg-black shadow-lg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={`${alt}：生成结果`} className="block w-full" />
      <div
        className="absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={before}
          alt={`${alt}：参考图`}
          className="h-full w-full object-cover"
        />
      </div>
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
        style={{ left: `${percent}%` }}
      />
      <span className="badge badge-neutral pointer-events-none absolute left-2 top-2">
        参考图
      </span>
      <span className="badge badge-neutral pointer-events-none absolute right-2 top-2">
        生成结果
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={percent}
        onChange={(e) => setPercent(Number(e.target.value))}
        aria-label="拖动对比参考图与生成结果"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
