"use client";

import { useState } from "react";
import { downloadMeme } from "@/lib/pet-caption";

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
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <img
          src={src}
          alt={caption}
          className="aspect-square w-full rounded-lg object-cover"
        />
        <span
          className="absolute inset-x-2 top-2 truncate text-center text-sm font-bold text-white"
          style={{
            textShadow:
              "0 1px 2px #000, 1px 0 2px #000, -1px 0 2px #000, 0 -1px 2px #000",
          }}
        >
          {caption}
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          setError("");
          downloadMeme(src, caption, fileName).catch((err: unknown) =>
            setError(err instanceof Error ? err.message : "下载失败"),
          );
        }}
        className="w-fit text-xs text-blue-600 hover:underline"
      >
        下载表情包
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
