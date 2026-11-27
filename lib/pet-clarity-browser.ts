import { grayFromRgba, laplacianVariance } from "./pet-clarity";

// 评分统一在 256px 宽度下计算，保证不同原图尺寸分数可比
export const CLARITY_SAMPLE_WIDTH = 256;

/** 在浏览器里把 Data URL 图片缩放到统一宽度并计算清晰度分数 */
export async function scoreDataUrl(dataUrl: string): Promise<number> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("照片无法解码，请更换图片"));
    image.src = dataUrl;
  });
  const scale = Math.min(1, CLARITY_SAMPLE_WIDTH / image.naturalWidth);
  const width = Math.max(3, Math.round(image.naturalWidth * scale));
  const height = Math.max(3, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("当前浏览器不支持 canvas，无法检测清晰度");
  }
  ctx.drawImage(image, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  return laplacianVariance(grayFromRgba(rgba), width, height);
}
