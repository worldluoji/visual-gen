import { NextResponse } from "next/server";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isJsonObject } from "@/lib/http";
import { REFERENCE_MAX_BYTES } from "@/lib/minimax";
import {
  GENERATED_DIR,
  parseImageDataUrl,
} from "@/lib/storage";
import {
  PET_NAME_MAX_LENGTH,
  PET_PHOTO_MAX,
  PET_PHOTO_MIN,
  makePet,
  petMediaFileName,
  readPets,
  upsertPet,
} from "@/lib/pets";

export async function GET() {
  try {
    return NextResponse.json({ pets: await readPets() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取宠物数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface CreatePetBody {
  name?: unknown;
  photos?: unknown;
  clarity?: unknown;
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
  const raw = body as CreatePetBody;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > PET_NAME_MAX_LENGTH) {
    return NextResponse.json(
      { error: `宠物名字需为 1-${PET_NAME_MAX_LENGTH} 个字符` },
      { status: 400 },
    );
  }
  if (
    !Array.isArray(raw.photos) ||
    raw.photos.length < PET_PHOTO_MIN ||
    raw.photos.length > PET_PHOTO_MAX
  ) {
    return NextResponse.json(
      { error: `请上传 ${PET_PHOTO_MIN}-${PET_PHOTO_MAX} 张宠物照片` },
      { status: 400 },
    );
  }
  if (
    !Array.isArray(raw.clarity) ||
    raw.clarity.length !== raw.photos.length ||
    raw.clarity.some((v) => typeof v !== "number" || !Number.isFinite(v))
  ) {
    return NextResponse.json({ error: "清晰度评分数据不合法" }, { status: 400 });
  }

  let parsed: { extension: string; bytes: Buffer }[];
  try {
    parsed = raw.photos.map((photo, i) => {
      if (typeof photo !== "string") {
        throw new Error(`第 ${i + 1} 张照片不是合法图片`);
      }
      const { extension, bytes } = parseImageDataUrl(photo);
      if (bytes.length > REFERENCE_MAX_BYTES) {
        throw new Error(`第 ${i + 1} 张照片超过 10MB`);
      }
      return { extension, bytes };
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "照片格式不合法";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const clarity = raw.clarity as number[];
  const id = crypto.randomUUID();
  const createdAt = Date.now();
  const written: string[] = [];
  try {
    await mkdir(GENERATED_DIR, { recursive: true });
    const photos = await Promise.all(
      parsed.map(async ({ extension, bytes }, i) => {
        const fileName = petMediaFileName(id, "photo", i + 1, extension);
        await writeFile(join(GENERATED_DIR, fileName), bytes);
        written.push(fileName);
        return {
          url: `/generated/${fileName}`,
          clarity: clarity[i],
        };
      }),
    );
    const pet = makePet({ id, name, photos, createdAt });
    await upsertPet(pet);
    return NextResponse.json({ pet }, { status: 201 });
  } catch (err) {
    // 落盘部分成功时清理，避免留下无主文件
    await Promise.all(
      written.map((fileName) =>
        unlink(join(GENERATED_DIR, fileName)).catch(() => undefined),
      ),
    );
    const message = err instanceof Error ? err.message : "创建宠物失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
