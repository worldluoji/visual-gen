import { describe, expect, it } from "vitest";
import {
  BLUR_THRESHOLD,
  grayFromRgba,
  isBlurry,
  laplacianVariance,
} from "./pet-clarity";

function solidRgba(width: number, height: number, rgb: [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

/** 按像素下标填充的棋盘图：相邻像素最大反差 */
function checkerboardRgba(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = (x + y) % 2 === 0 ? 255 : 0;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe("grayFromRgba", () => {
  it("长度等于像素数，灰度遵循 Rec.601 权重", () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
    const gray = grayFromRgba(rgba);
    expect(gray).toHaveLength(3);
    expect(gray[0]).toBeCloseTo(76, 0);
    expect(gray[1]).toBeCloseTo(150, 0);
    expect(gray[2]).toBeCloseTo(29, 0);
  });

  it("忽略 alpha 通道（8 字节一组）", () => {
    const gray = grayFromRgba(solidRgba(2, 2, [10, 20, 30]));
    expect(Array.from(gray)).toEqual([18, 18, 18, 18]);
  });
});

describe("laplacianVariance", () => {
  it.each([
    { name: "纯色图", rgba: solidRgba(8, 8, [128, 128, 128]), wantZero: true },
    { name: "棋盘图", rgba: checkerboardRgba(8, 8), wantZero: false },
  ])("$name 的拉普拉斯方差符号符合预期", ({ rgba, wantZero }) => {
    const gray = grayFromRgba(rgba);
    const score = laplacianVariance(gray, 8, 8);
    expect(Number.isFinite(score)).toBe(true);
    expect(score >= 0).toBe(true);
    if (wantZero) {
      expect(score).toBe(0);
    } else {
      expect(score).toBeGreaterThan(0);
    }
  });

  it("高频噪声的清晰度分数高于低频渐变", () => {
    const width = 16;
    const height = 16;
    const gradient = new Float32Array(width * height);
    const noise = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        gradient[i] = x * 16;
        noise[i] = (x + y) % 2 === 0 ? 255 : 0;
      }
    }
    expect(laplacianVariance(noise, width, height)).toBeGreaterThan(
      laplacianVariance(gradient, width, height),
    );
  });

  it("尺寸非法时返回 0 而非 NaN", () => {
    expect(laplacianVariance(new Float32Array(0), 0, 0)).toBe(0);
    expect(laplacianVariance(new Float32Array(4), 4, 4)).toBe(0);
  });
});

describe("isBlurry", () => {
  it.each([
    { score: -1, want: true },
    { score: 0, want: true },
    { score: BLUR_THRESHOLD - 1, want: true },
    { score: BLUR_THRESHOLD, want: false },
    { score: BLUR_THRESHOLD + 1, want: false },
  ])("分数 $score => $want", ({ score, want }) => {
    expect(isBlurry(score)).toBe(want);
  });
});
