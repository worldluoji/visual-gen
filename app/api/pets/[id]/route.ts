import { unlink, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import { REFERENCE_MAX_BYTES } from "@/lib/minimax";
import {
  PET_NAME_MAX_LENGTH,
  PET_PHOTO_MAX,
  addPetPhotos,
  deletePet,
  findPet,
  petMediaFileName,
  readPets,
  setPetName,
} from "@/lib/pets";
import { GENERATED_DIR, parseImageDataUrl } from "@/lib/storage";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "缺少宠物 id" }, { status: 400 });
  }
  try {
    const deleted = await deletePet(id);
    if (!deleted) {
      return NextResponse.json({ error: "宠物不存在或已被删除" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "删除宠物失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface PatchBody {
  name?: unknown;
  photos?: unknown;
  clarity?: unknown;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "缺少宠物 id" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是合法 JSON" }, { status: 400 });
  }
  if (!isJsonObject(body)) {
    return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
  }
  const raw = body as PatchBody;

  let name: string | undefined;
  if (raw.name !== undefined) {
    if (typeof raw.name !== "string" || raw.name.trim() === "" || raw.name.trim().length > PET_NAME_MAX_LENGTH) {
      return NextResponse.json(
        { error: `宠物名字需为 1-${PET_NAME_MAX_LENGTH} 个字符` },
        { status: 400 },
      );
    }
    name = raw.name.trim();
  }

  let photoInputs: string[] | undefined;
  let clarity: number[] | undefined;
  if (raw.photos !== undefined) {
    if (
      !Array.isArray(raw.photos) ||
      raw.photos.length === 0 ||
      raw.photos.some((value) => typeof value !== "string")
    ) {
      return NextResponse.json({ error: "照片必须是非空字符串数组" }, { status: 400 });
    }
    if (
      !Array.isArray(raw.clarity) ||
      raw.clarity.length !== raw.photos.length ||
      raw.clarity.some((value) => typeof value !== "number" || !Number.isFinite(value))
    ) {
      return NextResponse.json({ error: "清晰度评分数据不合法" }, { status: 400 });
    }
    photoInputs = raw.photos as string[];
    clarity = raw.clarity as number[];
  }

  if (name === undefined && photoInputs === undefined) {
    return NextResponse.json({ error: "没有可更新的字段" }, { status: 400 });
  }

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
  if (photoInputs && pet.photos.length + photoInputs.length > PET_PHOTO_MAX) {
    return NextResponse.json(
      { error: `照片最多 ${PET_PHOTO_MAX} 张，当前已有 ${pet.photos.length} 张` },
      { status: 400 },
    );
  }

  let parsed: { extension: string; bytes: Buffer }[] = [];
  try {
    if (photoInputs) {
      parsed = photoInputs.map((dataUrl) => {
        const { extension, bytes } = parseImageDataUrl(dataUrl);
        if (bytes.length > REFERENCE_MAX_BYTES) {
          throw new Error("单张照片不能超过 10MB");
        }
        return { extension, bytes };
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "照片格式不合法";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const written: string[] = [];
  try {
    if (photoInputs) {
      await mkdir(GENERATED_DIR, { recursive: true });
      const startSeq = pet.photos.length + 1;
      const newPhotos = await Promise.all(
        parsed.map(async ({ extension, bytes }, i) => {
          const fileName = petMediaFileName(id, "photo", startSeq + i, extension);
          await writeFile(join(GENERATED_DIR, fileName), bytes);
          written.push(fileName);
          return { url: `/generated/${fileName}`, clarity: clarity![i] };
        }),
      );
      if (!(await addPetPhotos(id, newPhotos))) {
        throw new Error("宠物已被删除");
      }
    }
    if (name !== undefined && !(await setPetName(id, name))) {
      throw new Error("宠物已被删除");
    }
    return NextResponse.json({ ok: true, ...(name ? { name } : {}) });
  } catch (err) {
    // 本次落盘的文件随失败一并清理，避免留下无主媒体
    await Promise.all(
      written.map((fileName) =>
        unlink(join(GENERATED_DIR, fileName)).catch(() => undefined),
      ),
    );
    const message = err instanceof Error ? err.message : "更新宠物失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
