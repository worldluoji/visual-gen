import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { deleteGroupsForPet } from "./pet-groups";
import { GENERATED_DIR } from "./storage";
import { VIDEO_POLL_TIMEOUT_MS } from "./video";
import type { Pet, PetActionState, PetCard, PetPhoto } from "./pet-types";

export type { Pet, PetActionState, PetCard, PetPhoto } from "./pet-types";
export {
  PET_NAME_MAX_LENGTH,
  PET_PHOTO_MAX,
  PET_PHOTO_MIN,
  isPetBusy,
} from "./pet-types";

export const PETS_FILE = join(process.cwd(), "data", "pets.json");

const PET_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const;

/** 从上游 URL 取图片扩展名，非法或缺失回退 png（与落盘文件命名一致） */
export function petImageExtension(url: string): string {
  try {
    const ext = new URL(url).pathname.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase();
    if (ext && (PET_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
      return ext === "jpeg" ? "jpg" : ext;
    }
  } catch {
    // 非 URL（如相对路径）按 png 处理
  }
  return "png";
}

// 宠物媒体独立命名（pet-{uuid}-{kind}-{seq}），与历史清理正则 \d+-\d+ 不冲突
export const PET_MEDIA_KINDS = ["photo", "base", "card", "meme", "action"] as const;
export type PetMediaKind = (typeof PET_MEDIA_KINDS)[number];

export const PET_MEDIA_FILE_RE =
  /^\/generated\/(pet-[0-9a-f-]{36}-(?:photo|base|card|meme|action)-\d+\.(?:png|jpe?g|webp|mp4))$/;

export function isPetMediaPath(path: string): boolean {
  return PET_MEDIA_FILE_RE.test(path);
}

export function petMediaFileName(
  petId: string,
  kind: PetMediaKind,
  seq: number,
  ext: string,
): string {
  return `pet-${petId}-${kind}-${seq}.${ext}`;
}

export function makePet(args: {
  id: string;
  name: string;
  photos: PetPhoto[];
  createdAt: number;
}): Pet {
  return {
    id: args.id,
    name: args.name,
    photos: args.photos,
    cards: [],
    actions: [],
    createdAt: args.createdAt,
  };
}

export function findPet(pets: readonly Pet[], id: string): Pet | undefined {
  return pets.find((pet) => pet.id === id);
}

/** 同一动作已有进行中任务时拒绝重复提交，避免覆盖 taskId 导致旧任务失联 */
export function hasPendingAction(pet: Pet, actionId: string): boolean {
  return pet.actions.some(
    (a) => a.actionId === actionId && Boolean(a.pendingTaskId),
  );
}

/** 已有最终视频且无待处理任务：轮询命中即返回缓存，避免重复下载与计数 */
export function isPetActionFinalized(state: PetActionState): boolean {
  return Boolean(state.videoUrl) && !state.pendingTaskId;
}

/** 进行中任务是否超出轮询上限；startedAt 缺失/非法时按未超时处理，避免误杀旧任务 */
export function isPetActionTaskTimedOut(
  state: PetActionState,
  now: number = Date.now(),
  timeoutMs: number = VIDEO_POLL_TIMEOUT_MS,
): boolean {
  if (!state.pendingTaskId) {
    return false;
  }
  const startedAt = state.taskStartedAt;
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt) || startedAt <= 0) {
    return false;
  }
  return now - startedAt > timeoutMs;
}

/** 仅文件不存在视为空列表；JSON 损坏、权限/非文件等错误一律显式上抛 */
export async function readPets(petsFile: string = PETS_FILE): Promise<Pet[]> {
  let raw: string;
  try {
    raw = await readFile(petsFile, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`读取宠物数据失败: ${detail}`);
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("not an array");
    }
    return parsed as Pet[];
  } catch {
    throw new Error("宠物数据文件已损坏，请删除 data/pets.json 后重试");
  }
}

export async function writePets(
  pets: readonly Pet[],
  petsFile: string = PETS_FILE,
): Promise<void> {
  await mkdir(join(petsFile, ".."), { recursive: true });
  await writeFile(petsFile, JSON.stringify(pets, null, 2), "utf-8");
}

export async function upsertPet(
  pet: Pet,
  petsFile: string = PETS_FILE,
): Promise<void> {
  const pets = await readPets(petsFile);
  const index = pets.findIndex((p) => p.id === pet.id);
  if (index >= 0) {
    pets[index] = pet;
  } else {
    pets.unshift(pet);
  }
  await writePets(pets, petsFile);
}

async function mutatePet(
  petId: string,
  petsFile: string,
  mutate: (pet: Pet) => void,
): Promise<boolean> {
  const pets = await readPets(petsFile);
  const pet = findPet(pets, petId);
  if (!pet) {
    return false;
  }
  mutate(pet);
  await writePets(pets, petsFile);
  return true;
}

export function setPetBaseImage(
  petId: string,
  url: string,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    pet.baseImage = url;
  });
}

export function setPetName(
  petId: string,
  name: string,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    pet.name = name;
  });
}

export function addPetPhotos(
  petId: string,
  photos: PetPhoto[],
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    pet.photos.push(...photos);
  });
}

/** 分享页每次访问累加浏览量；写入失败由调用方吞掉，不影响页面渲染 */
export function recordPetView(
  petId: string,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    pet.views = (pet.views ?? 0) + 1;
  });
}

/** 收集宠物引用的全部本系统媒体文件名；远端路径与历史命名均忽略 */
export function collectPetMediaFileNames(pet: Pet): string[] {
  const paths = [
    ...pet.photos.map((photo) => photo.url),
    pet.baseImage,
    ...pet.cards.flatMap((card) => [card.cardUrl, card.memeUrl]),
    ...pet.actions.map((action) => action.videoUrl),
  ];
  const names: string[] = [];
  for (const path of paths) {
    const match = path ? PET_MEDIA_FILE_RE.exec(path) : null;
    if (match) {
      names.push(match[1]);
    }
  }
  return names;
}

/** 删除宠物并清理其全部落盘媒体；先写回数据再删文件（崩溃最坏留孤儿文件） */
export async function deletePet(
  petId: string,
  petsFile: string = PETS_FILE,
  generatedDir: string = GENERATED_DIR,
): Promise<boolean> {
  const pets = await readPets(petsFile);
  const index = pets.findIndex((pet) => pet.id === petId);
  if (index < 0) {
    return false;
  }
  const [removed] = pets.splice(index, 1);
  // 先清理引用该宠物的合照，再写宠物数据：中途失败时最坏是宠物还在、合照已删，
  // 不会出现「宠物已删但合照仍引用它」的悬空记录
  await deleteGroupsForPet(
    petId,
    join(dirname(petsFile), "pet-groups.json"),
    generatedDir,
  );
  await writePets(pets, petsFile);
  for (const name of collectPetMediaFileNames(removed)) {
    try {
      await unlink(join(generatedDir, name));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn(`宠物媒体文件清理失败: ${name}`, err);
      }
    }
  }
  return true;
}

export function setPetCard(
  petId: string,
  card: PetCard,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    const index = pet.cards.findIndex((c) => c.templateId === card.templateId);
    if (index >= 0) {
      pet.cards[index] = { ...pet.cards[index], ...card };
    } else {
      pet.cards.push(card);
    }
  });
}

function findActionState(pet: Pet, actionId: string): PetActionState | undefined {
  return pet.actions.find((a) => a.actionId === actionId);
}

export function setPetActionTask(
  petId: string,
  actionId: string,
  taskId: string,
  startedAt: number,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    const state = findActionState(pet, actionId);
    if (state) {
      state.pendingTaskId = taskId;
      state.taskStartedAt = startedAt;
      delete state.videoUrl;
      delete state.error;
    } else {
      pet.actions.push({ actionId, pendingTaskId: taskId, taskStartedAt: startedAt });
    }
  });
}

export function attachPetActionVideo(
  petId: string,
  actionId: string,
  videoUrl: string,
  petsFile: string = PETS_FILE,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    const state = findActionState(pet, actionId);
    if (!state) {
      pet.actions.push({ actionId, videoUrl });
      return;
    }
    state.videoUrl = videoUrl;
    delete state.pendingTaskId;
    delete state.taskStartedAt;
    delete state.error;
  });
}

export function clearPetActionTask(
  petId: string,
  actionId: string,
  petsFile: string = PETS_FILE,
  error?: string,
): Promise<boolean> {
  return mutatePet(petId, petsFile, (pet) => {
    const state = findActionState(pet, actionId);
    if (!state) {
      return;
    }
    delete state.pendingTaskId;
    delete state.taskStartedAt;
    if (error) {
      state.error = error;
    } else {
      delete state.error;
    }
  });
}

const PET_MEDIA_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
};

/** 宠物本地媒体转 Data URL，供上游生图/生视频接口使用 */
export async function localPetFileToDataUrl(
  path: string,
  generatedDir: string = GENERATED_DIR,
): Promise<string> {
  const match = PET_MEDIA_FILE_RE.exec(path);
  if (!match) {
    throw new Error("宠物媒体路径不合法，仅允许本系统的宠物文件");
  }
  const fileName = match[1];
  let buffer: Buffer;
  try {
    buffer = await readFile(join(generatedDir, fileName));
  } catch {
    throw new Error(`宠物媒体文件不存在或已被清理: ${fileName}`);
  }
  const ext = fileName.match(/\.([a-zA-Z0-9]+)$/)?.[1] ?? "png";
  return `data:${PET_MEDIA_MIME[ext] ?? "application/octet-stream"};base64,${buffer.toString("base64")}`;
}
