// 纯前端清晰度检测：灰度图拉普拉斯方差，零依赖、无网络
// 阈值按经验取值，分数低于阈值视为模糊，仅提示不拦截
export const BLUR_THRESHOLD = 100;

const LAPLACIAN_CENTER = -4;
const LAPLACIAN_NEIGHBOR = 1;
const LUMA_RED = 0.299;
const LUMA_GREEN = 0.587;
const LUMA_BLUE = 0.114;
const RGBA_CHANNELS = 4;

/** RGBA -> 灰度（Rec.601 亮度权重），每 4 字节取一个像素 */
export function grayFromRgba(rgba: ArrayLike<number>): Float32Array {
  const count = Math.floor(rgba.length / RGBA_CHANNELS);
  const gray = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const at = i * RGBA_CHANNELS;
    gray[i] = Math.round(
      LUMA_RED * rgba[at] +
        LUMA_GREEN * rgba[at + 1] +
        LUMA_BLUE * rgba[at + 2],
    );
  }
  return gray;
}

/** 拉普拉斯卷积后取方差：值越大边缘越锐利；尺寸或数据不合法返回 0 */
export function laplacianVariance(
  gray: ArrayLike<number>,
  width: number,
  height: number,
): number {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 3 ||
    height < 3 ||
    gray.length < width * height
  ) {
    return 0;
  }
  const total = (width - 2) * (height - 2);
  const values = new Float64Array(total);
  let k = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      values[k++] =
        LAPLACIAN_CENTER * gray[i] +
        LAPLACIAN_NEIGHBOR *
          (gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width]);
    }
  }
  let mean = 0;
  for (const value of values) mean += value;
  mean /= total;
  let variance = 0;
  for (const value of values) variance += (value - mean) ** 2;
  return variance / total;
}

export function isBlurry(score: number): boolean {
  return score < BLUR_THRESHOLD;
}
