import { NextResponse } from "next/server";
import { generateImages } from "@/lib/minimax";
import {
  composePetPrompt,
  PET_BASE_PROMPT,
} from "@/lib/pet-templates";
import {
  findPet,
  localPetFileToDataUrl,
  petImageExtension,
  petMediaFileName,
  readPets,
  setPetBaseImage,
} from "@/lib/pets";
import { acquirePetQuota, petUpstreamError, releasePetQuota } from "@/lib/pet-quota";
import { recordUsage } from "@/lib/usage";
import { saveGeneratedFile } from "@/lib/storage";

const DEFAULT_MODEL = "MiniMax-H3-Image";
const BASE_AREA = "1K";
const SQUARE = "1:1";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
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
  if (pet.photos.length === 0) {
    return NextResponse.json({ error: "该宠物没有参考照片" }, { status: 400 });
  }

  const quota = await acquirePetQuota("images", 1);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.message }, { status: quota.status });
  }

  try {
    const images = await Promise.all(
      pet.photos.map((photo) => localPetFileToDataUrl(photo.url)),
    );
    const result = await generateImages(
      {
        model: DEFAULT_MODEL,
        prompt: composePetPrompt(PET_BASE_PROMPT),
        aspectRatio: SQUARE,
        area: BASE_AREA,
        n: 1,
        images,
      },
      quota.apiKey,
    );
    const remoteUrl = result.imageUrls[0];
    const fileName = petMediaFileName(id, "base", 1, petImageExtension(remoteUrl));
    const saved = await saveGeneratedFile(remoteUrl, fileName);
    if (!saved) {
      return NextResponse.json({ error: "基准形象下载失败，请重试" }, { status: 502 });
    }
    const baseImage = `/generated/${fileName}`;
    const ok = await setPetBaseImage(id, baseImage);
    if (!ok) {
      return NextResponse.json({ error: "宠物已被删除" }, { status: 404 });
    }
    await recordUsage("images", result.successCount);
    return NextResponse.json({ baseImage });
  } catch (err) {
    const { message, status } = petUpstreamError(err, "生成基准形象失败");
    return NextResponse.json({ error: message }, { status });
  } finally {
    releasePetQuota();
  }
}
