import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import { generateImages } from "@/lib/minimax";
import {
  appendGroup,
  groupMediaFileName,
  makeGroup,
  readGroups,
  validateGroupRequest,
} from "@/lib/pet-groups";
import {
  GROUP_MODE_PROMPTS,
  composeGroupPrompt,
} from "@/lib/pet-templates";
import {
  findPet,
  localPetFileToDataUrl,
  petImageExtension,
  readPets,
} from "@/lib/pets";
import { acquirePetQuota, petUpstreamError, releasePetQuota } from "@/lib/pet-quota";
import { GENERATED_DIR, saveGeneratedFile } from "@/lib/storage";
import { recordUsage } from "@/lib/usage";
import type { GroupMode } from "@/lib/pet-types";

export async function GET() {
  try {
    return NextResponse.json({ groups: await readGroups() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取合照数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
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
    petIds?: unknown;
    mode?: unknown;
    prompt?: unknown;
  };
  const invalid = validateGroupRequest(raw.petIds, raw.mode, raw.prompt);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }
  const petIds = raw.petIds as string[];
  const mode = raw.mode as GroupMode;
  const customPrompt =
    typeof raw.prompt === "string" ? raw.prompt.trim() : "";

  let pets;
  try {
    pets = await readPets();
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取宠物数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  const selected = petIds.map((id) => findPet(pets, id));
  if (selected.some((pet) => !pet)) {
    return NextResponse.json({ error: "有宠物不存在或已被删除" }, { status: 404 });
  }
  const notReady = selected.find((pet) => !pet?.baseImage);
  if (notReady) {
    return NextResponse.json(
      { error: `${notReady!.name} 还没有基准形象，请先生成` },
      { status: 400 },
    );
  }

  const quota = await acquirePetQuota("images", 1);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.message }, { status: quota.status });
  }

  try {
    // 每只宠物的基准图均为独立参考图，顺序与 petIds 一致
    const images = await Promise.all(
      selected.map((pet) => localPetFileToDataUrl(pet!.baseImage!)),
    );
    const description = customPrompt || GROUP_MODE_PROMPTS[mode];
    const result = await generateImages(
      {
        model: "MiniMax-H3-Image",
        prompt: composeGroupPrompt(description),
        aspectRatio: mode === "pk" ? "16:9" : "1:1",
        area: "1K",
        n: 1,
        images,
      },
      quota.apiKey,
    );
    const remoteUrl = result.imageUrls[0];
    if (!remoteUrl) {
      throw new Error("合照生成失败，请重试");
    }
    const id = crypto.randomUUID();
    const fileName = groupMediaFileName(id, 1, petImageExtension(remoteUrl));
    const saved = await saveGeneratedFile(remoteUrl, fileName);
    if (!saved) {
      return NextResponse.json({ error: "图片下载失败，请重试" }, { status: 502 });
    }
    const savedPath = join(GENERATED_DIR, fileName);
    const group = makeGroup({
      id,
      createdAt: Date.now(),
      petIds,
      mode,
      imageUrl: `/generated/${fileName}`,
      prompt: description,
    });
    try {
      await appendGroup(group);
    } catch (err) {
      // 记录写失败则删掉刚落盘的图片，避免无人引用的孤儿文件
      try {
        await unlink(savedPath);
      } catch (cleanupErr) {
        console.warn(`合照图片回滚清理失败: ${fileName}`, cleanupErr);
      }
      throw err;
    }
    await recordUsage("images", result.successCount);
    return NextResponse.json({ group });
  } catch (err) {
    const { message, status } = petUpstreamError(err, "生成合照失败");
    return NextResponse.json({ error: message }, { status });
  } finally {
    releasePetQuota();
  }
}
