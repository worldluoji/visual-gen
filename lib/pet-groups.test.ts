import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  GROUP_MAX_PETS,
  GROUP_MEDIA_FILE_RE,
  GROUP_MIN_PETS,
  GROUP_PROMPT_MAX_LENGTH,
  appendGroup,
  collectGroupMediaFileNames,
  deleteGroup,
  deleteGroupsForPet,
  groupMediaFileName,
  groupsContainingPet,
  makeGroup,
  readGroups,
  validateGroupRequest,
  type PetGroup,
} from "./pet-groups";

function group(id: string, petIds: string[], imageUrl = `/generated/group-${id}-1.png`): PetGroup {
  return {
    id,
    createdAt: 1,
    petIds,
    mode: "photo",
    imageUrl,
    prompt: "一起玩耍",
  };
}

describe("validateGroupRequest", () => {
  const cases: {
    name: string;
    petIds: unknown;
    mode: unknown;
    prompt: unknown;
    want: string | null;
  }[] = [
    { name: "两只宠物合法", petIds: ["a", "b"], mode: "photo", prompt: "", want: null },
    { name: "六只宠物合法", petIds: ["1", "2", "3", "4", "5", "6"], mode: "pk", prompt: "对战", want: null },
    { name: "petIds 非数组", petIds: "a,b", mode: "photo", prompt: "", want: "宠物列表必须是数组" },
    { name: "宠物数量不足", petIds: ["a"], mode: "photo", prompt: "", want: `合照至少需要 ${GROUP_MIN_PETS} 只宠物` },
    { name: "宠物数量超限", petIds: ["1", "2", "3", "4", "5", "6", "7"], mode: "photo", prompt: "", want: `合照最多支持 ${GROUP_MAX_PETS} 只宠物` },
    { name: "重复宠物 id", petIds: ["a", "a"], mode: "photo", prompt: "", want: "不能重复选择同一只宠物" },
    { name: "非法宠物 id", petIds: ["a", 42], mode: "photo", prompt: "", want: "宠物 id 不合法" },
    { name: "非法模式", petIds: ["a", "b"], mode: "battle", prompt: "", want: "mode 必须是 photo / pk 之一" },
    { name: "描述非字符串", petIds: ["a", "b"], mode: "photo", prompt: 42, want: "描述必须是字符串" },
    { name: "描述超长", petIds: ["a", "b"], mode: "photo", prompt: "字".repeat(GROUP_PROMPT_MAX_LENGTH + 1), want: `描述最长 ${GROUP_PROMPT_MAX_LENGTH} 字符` },
  ];

  it.each(cases)("$name", ({ petIds, mode, prompt, want }) => {
    expect(validateGroupRequest(petIds, mode, prompt)).toBe(want);
  });
});

describe("makeGroup / 媒体命名", () => {
  it("生成 uuid 记录并保留入参；模式与描述原样保存", () => {
    expect(
      makeGroup({
        id: "g1",
        createdAt: 42,
        petIds: ["a", "b"],
        mode: "pk",
        imageUrl: "/generated/group-g1-1.png",
        prompt: "对决",
      }),
    ).toEqual({
      id: "g1",
      createdAt: 42,
      petIds: ["a", "b"],
      mode: "pk",
      imageUrl: "/generated/group-g1-1.png",
      prompt: "对决",
    });
  });

  it("媒体名只认 group-{uuid}-{seq}，排除路径穿越与宠物媒体", () => {
    expect(GROUP_MEDIA_FILE_RE.test("/generated/group-123e4567-e89b-12d3-a456-426614174000-1.png")).toBe(true);
    expect(GROUP_MEDIA_FILE_RE.test("/generated/group-123e4567-e89b-12d3-a456-426614174000-1.mp4")).toBe(false);
    expect(GROUP_MEDIA_FILE_RE.test("/generated/pet-123e4567-e89b-12d3-a456-426614174000-base-1.png")).toBe(false);
    expect(GROUP_MEDIA_FILE_RE.test("/generated/group-123e4567-e89b-12d3-a456-426614174000-1.png/../../x")).toBe(false);
  });

  it("collectGroupMediaFileNames 仅汇总本系统媒体路径并去重", () => {
    expect(
      collectGroupMediaFileNames(
        group("g1", ["a", "b"], "/generated/group-g1-1.jpg"),
      ),
    ).toEqual(["group-g1-1.jpg"]);
    expect(collectGroupMediaFileNames(group("g1", ["a"], "https://x/a.png"))).toEqual([]);
  });

  it("groupMediaFileName 使用规范命名", () => {
    expect(groupMediaFileName("g1", 2, "webp")).toBe("group-g1-2.webp");
  });
});

describe("groupsContainingPet", () => {
  it("返回包含指定宠物的合照，不修改入参", () => {
    const groups = [group("g1", ["a", "b"]), group("g2", ["c", "d"]), group("g3", ["a", "c"])];
    expect(groupsContainingPet(groups, "a")).toEqual([groups[0], groups[2]]);
    expect(groups).toHaveLength(3);
  });
});

describe("合照持久化与文件清理", () => {
  let dir: string;
  let file: string;
  let genDir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "visual-gen-groups-"));
    file = join(dir, "pet-groups.json");
    genDir = join(dir, "generated");
    await mkdir(genDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function exists(name: string): Promise<boolean> {
    try {
      await readFile(join(genDir, name));
      return true;
    } catch {
      return false;
    }
  }

  it("文件不存在视为空列表；损坏 JSON 显式抛错，不静默覆盖已有数据", async () => {
    expect(await readGroups(file)).toEqual([]);
    await writeFile(file, "{bad", "utf-8");
    await expect(readGroups(file)).rejects.toThrow(/损坏/);
    await writeFile(file, '{"not":"array"}', "utf-8");
    await expect(readGroups(file)).rejects.toThrow(/损坏/);
  });

  it("畸形条目显式抛错，避免删除宠物时运行时崩溃", async () => {
    await writeFile(file, JSON.stringify([{ id: "bad", petIds: "not-array" }]), "utf-8");
    await expect(readGroups(file)).rejects.toThrow(/损坏/);
  });

  it("追加写回后按 id 删除并清理媒体文件", async () => {
    await appendGroup(group("g1", ["a", "b"]), file);
    await writeFile(join(genDir, "group-g1-1.png"), "image");
    expect(await readGroups(file)).toHaveLength(1);
    expect(await deleteGroup("g1", file, genDir)).toBe(true);
    expect(await readGroups(file)).toEqual([]);
    expect(await exists("group-g1-1.png")).toBe(false);
    expect(await deleteGroup("g1", file, genDir)).toBe(false);
  });

  it("删除宠物时连带移除包含它的合照，其他合照文件保留", async () => {
    await appendGroup(group("g1", ["a", "b"]), file);
    await appendGroup(group("g2", ["c", "d"]), file);
    await writeFile(join(genDir, "group-g1-1.png"), "a");
    await writeFile(join(genDir, "group-g2-1.png"), "c");
    expect(await deleteGroupsForPet("a", file, genDir)).toEqual(["g1"]);
    expect((await readGroups(file)).map((g) => g.id)).toEqual(["g2"]);
    expect(await exists("group-g1-1.png")).toBe(false);
    expect(await exists("group-g2-1.png")).toBe(true);
  });
});
