// 中文字幕在浏览器用 canvas 叠加（模型画中文不可靠），导出即带文案
export const MEME_CAPTION_MAX_LENGTH = 30;

/** 自定义文案回退与截断：空文案用默认，避免下载出无字图 */
export function normalizeMemeCaption(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  const value = trimmed === "" ? fallback.trim() : trimmed;
  return (value === "" ? fallback : value).slice(0, MEME_CAPTION_MAX_LENGTH);
}

export async function composeMemeDataUrl(
  imageUrl: string,
  caption: string,
): Promise<string> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("表情包图片无法加载"));
    image.src = imageUrl;
  });
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("当前浏览器不支持 canvas，无法叠加文案");
  }
  ctx.drawImage(image, 0, 0, width, height);

  let fontSize = Math.max(24, Math.round(width * 0.08));
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const y = Math.round(height * 0.04);
  while (fontSize > 12) {
    ctx.font = `bold ${fontSize}px sans-serif`;
    if (ctx.measureText(caption).width <= width * 0.9) break;
    fontSize -= 2;
  }
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.15));
  ctx.strokeStyle = "#000000";
  ctx.fillStyle = "#ffffff";
  ctx.strokeText(caption, width / 2, y);
  ctx.fillText(caption, width / 2, y);
  return canvas.toDataURL("image/png");
}

export async function downloadMeme(
  imageUrl: string,
  caption: string,
  fileName: string,
): Promise<void> {
  const dataUrl = await composeMemeDataUrl(imageUrl, caption);
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
