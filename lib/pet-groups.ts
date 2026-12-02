import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { GENERATED_DIR } from "./storage";
import {
  GROUP_MAX_PETS,
  GROUP_MIN_PETS,
  GROUP_MODES,
  GROUP_PROMPT_MAX_LENGTH,
  type GroupMode,
  type PetGroup,
} from "./pet-types";

export const GROUPS_FILE = join(process.cwd(), "data", "pet-groups.json");

export {
  GROUP_MAX_PETS,
  GROUP_MIN_PETS,
  GROUP_PROMPT_MAX_LENGTH,
  type GroupMode,
  type PetGroup,
} from "./pet-types";

// 合照媒体独立命名 group-{uuid}-{seq}，不被历史/宠物媒体的清理正则命中
export const GROUP_MEDIA_FILE_RE =
  /^\/generated\/(group-[A-Za-z0-9-]{1,36}-\d+\.(?:png|jpe?g|webp))$/;

export function groupMediaFileName(
  groupId: string,
  seq: number,
  ext: string,
): string {
  return `group-${groupId}-${seq}.${ext}`;
}

/** 合照请求校验：数量、重复、id 格式、模式与描述长度 */
export function validateGroupRequest(
  petIds: unknown,
  mode: unknown,
  prompt: unknown,
): string | null {
  if (!Array.isArray(petIds)) {
    return "宠物列表必须是数组";
  }
  if (petIds.length < GROUP_MIN_PETS) {
    return `合照至少需要 ${GROUP_MIN_PETS} 只宠物`;
  }
  if (petIds.length > GROUP_MAX_PETS) {
    return `合照最多支持 ${GROUP_MAX_PETS} 只宠物`;
  }
  if (new Set(petIds).size !== petIds.length) {
    return "不能重复选择同一只宠物";
  }
  if (
    petIds.some((id) => typeof id !== "string" || id.trim() === "")
  ) {
    return "宠物 id 不合法";
  }
  if (!(GROUP_MODES as readonly string[]).includes(mode as string)) {
    return "mode 必须是 photo / pk 之一";
  }
  if (prompt !== undefined && typeof prompt !== "string") {
    return "描述必须是字符串";
  }
  if (typeof prompt === "string" && prompt.length > GROUP_PROMPT_MAX_LENGTH) {
    return `描述最长 ${GROUP_PROMPT_MAX_LENGTH} 字符`;
  }
  return null;
}

export function makeGroup(args: {
  id: string;
  createdAt: number;
  petIds: string[];
  mode: GroupMode;
  imageUrl: string;
  prompt: string;
}): PetGroup {
  return {
    id: args.id,
    createdAt: args.createdAt,
    petIds: args.petIds,
    mode: args.mode,
    imageUrl: args.imageUrl,
    prompt: args.prompt,
  };
}

function isPetGroup(value: unknown): value is PetGroup {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    obj.id !== "" &&
    typeof obj.createdAt === "number" &&
    Number.isFinite(obj.createdAt) &&
    Array.isArray(obj.petIds) &&
    obj.petIds.every((id) => typeof id === "string") &&
    (GROUP_MODES as readonly string[]).includes(obj.mode as string) &&
    typeof obj.imageUrl === "string" &&
    obj.imageUrl !== "" &&
    typeof obj.prompt === "string"
  );
}

/** 仅文件不存在视为空列表；损坏或权限错误显式上抛，避免 appendGroup 静默覆盖历史 */
export async function readGroups(
  groupsFile: string = GROUPS_FILE,
): Promise<PetGroup[]> {
  let raw: string;
  try {
    raw = await readFile(groupsFile, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`读取合照数据失败: ${detail}`);
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((item) => !isPetGroup(item))) {
      throw new Error("not an array of groups");
    }
    return parsed as PetGroup[];
  } catch {
    throw new Error("合照数据文件已损坏，请删除 data/pet-groups.json 后重试");
  }
}

export async function appendGroup(
  group: PetGroup,
  groupsFile: string = GROUPS_FILE,
): Promise<PetGroup[]> {
  const groups = await readGroups(groupsFile);
  const next = [group, ...groups];
  await mkdir(dirname(groupsFile), { recursive: true });
  await writeFile(groupsFile, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

export function collectGroupMediaFileNames(group: PetGroup): string[] {
  const match = GROUP_MEDIA_FILE_RE.exec(group.imageUrl);
  return match ? [match[1]] : [];
}

export function groupsContainingPet(
  groups: readonly PetGroup[],
  petId: string,
): PetGroup[] {
  return groups.filter((group) => group.petIds.includes(petId));
}

async function removeGroupFiles(
  groups: readonly PetGroup[],
  generatedDir: string,
): Promise<void> {
  for (const group of groups) {
    for (const name of collectGroupMediaFileNames(group)) {
      try {
        await unlink(join(generatedDir, name));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
          console.warn(`合照媒体文件清理失败: ${name}`, err);
        }
      }
    }
  }
}

/** 删除单个合照记录及其媒体；不存在返回 false */
export async function deleteGroup(
  groupId: string,
  groupsFile: string = GROUPS_FILE,
  generatedDir: string = GENERATED_DIR,
): Promise<boolean> {
  const groups = await readGroups(groupsFile);
  const index = groups.findIndex((group) => group.id === groupId);
  if (index < 0) {
    return false;
  }
  const [removed] = groups.splice(index, 1);
  await writeFile(groupsFile, JSON.stringify(groups, null, 2), "utf-8");
  await removeGroupFiles([removed], generatedDir);
  return true;
}

/** 删除宠物时连带移除包含它的合照，返回被删除的合照 id */
export async function deleteGroupsForPet(
  petId: string,
  groupsFile: string = GROUPS_FILE,
  generatedDir: string = GENERATED_DIR,
): Promise<string[]> {
  const groups = await readGroups(groupsFile);
  const removed = groupsContainingPet(groups, petId);
  if (removed.length === 0) {
    return [];
  }
  const kept = groups.filter((group) => !group.petIds.includes(petId));
  await writeFile(groupsFile, JSON.stringify(kept, null, 2), "utf-8");
  await removeGroupFiles(removed, generatedDir);
  return removed.map((group) => group.id);
}
