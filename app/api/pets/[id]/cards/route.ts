import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import { generateImages } from "@/lib/minimax";
import {
  findProfession,
  professionSeq,
  selectPetPrompt,
  validateCustomPetPrompt,
} from "@/lib/pet-templates";
import {
  findPet,
  localPetFileToDataUrl,
  petImageExtension,
  petMediaFileName,
  readPets,
  setPetCard,
} from "@/lib/pets";
import { acquirePetQuota, petUpstreamError, releasePetQuota } from "@/lib/pet-quota";
import { saveGeneratedFile } from "@/lib/storage";
import { recordUsage } from "@/lib/usage";

const DEFAULT_MODEL = "MiniMax-H3-Image";
const SQUARE = "1:1";
const CARD_AREA = "1K";
const VARIANTS = ["card", "meme"] as const;
type Variant = (typeof VARIANTS)[number];

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是合法 JSON" }, { status: 400 });
  }
  if (!isJsonObject(body)) {
    return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
  }
  const raw = body as {
    templateId?: unknown;
    variant?: unknown;
    customPrompt?: unknown;
  };
  const invalidPrompt = validateCustomPetPrompt(raw.customPrompt);
  if (invalidPrompt) {
    return NextResponse.json({ error: invalidPrompt }, { status: 400 });
  }
  const customPrompt =
    typeof raw.customPrompt === "string" ? raw.customPrompt : undefined;
  const profession = findProfession(String(raw.templateId ?? ""));
  if (!profession) {
    return NextResponse.json({ error: "未知的职业模板" }, { status: 400 });
  }
  if (!(VARIANTS as readonly string[]).includes(String(raw.variant))) {
    return NextResponse.json(
      { error: `variant 必须是 ${VARIANTS.join(" / ")} 之一` },
      { status: 400 },
    );
  }
  const variant = raw.variant as Variant;

  let pets;
  try {
    pets = await readPets();
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取宠物数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  const pet = findPet(pets, id);
  if (!pet) {
    return NextResponse.json({ error: "宠物不存在或已被删除" }, { status: 404 });
  }
  if (!pet.baseImage) {
    return NextResponse.json({ error: "请先生成宠物基准形象" }, { status: 400 });
  }

  const quota = await acquirePetQuota("images", 1);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.message }, { status: quota.status });
  }

  try {
    // 基准图在前、原始照片在后：一致性的主锚点是基准图
    const images = await Promise.all(
      [pet.baseImage, ...pet.photos.map((photo) => photo.url)].map((path) =>
        localPetFileToDataUrl(path),
      ),
    );
    const result = await generateImages(
      {
        model: DEFAULT_MODEL,
        prompt: selectPetPrompt(profession, variant, customPrompt),
        aspectRatio: SQUARE,
        area: CARD_AREA,
        n: 1,
        style: profession.style,
        images,
      },
      quota.apiKey,
    );
    const remoteUrl = result.imageUrls[0];
    const seq = professionSeq(profession.id);
    const fileName = petMediaFileName(
      id,
      variant,
      seq,
      petImageExtension(remoteUrl),
    );
    const saved = await saveGeneratedFile(remoteUrl, fileName);
    if (!saved) {
      return NextResponse.json({ error: "图片下载失败，请重试" }, { status: 502 });
    }
    const url = `/generated/${fileName}`;
    const ok = await setPetCard(id, {
      templateId: profession.id,
      [variant === "card" ? "cardUrl" : "memeUrl"]: url,
    });
    if (!ok) {
      return NextResponse.json({ error: "宠物已被删除" }, { status: 404 });
    }
    await recordUsage("images", result.successCount);
    return NextResponse.json({ url });
  } catch (err) {
    const { message, status } = petUpstreamError(err, "生成职业卡失败");
    return NextResponse.json({ error: message }, { status });
  } finally {
    releasePetQuota();
  }
}
