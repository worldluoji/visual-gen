import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PetActionState } from "./pet-types";
import { VIDEO_POLL_TIMEOUT_MS } from "./video";
import { appendGroup, makeGroup, readGroups } from "./pet-groups";
import {
  PET_MEDIA_FILE_RE,
  addPetPhotos,
  attachPetActionVideo,
  clearPetActionTask,
  collectPetMediaFileNames,
  deletePet,
  findPet,
  hasPendingAction,
  isPetActionFinalized,
  isPetActionTaskTimedOut,
  isPetBusy,
  isPetMediaPath,
  localPetFileToDataUrl,
  makePet,
  petImageExtension,
  petMediaFileName,
  readPets,
  recordPetView,
  setPetActionTask,
  setPetName,
  setPetBaseImage,
  setPetCard,
  upsertPet,
  type Pet,
  type PetPhoto,
} from "./pets";

const PET_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTHER_ID = "11111111-2222-4333-8444-555555555555";
const PHOTOS: PetPhoto[] = [
  { url: `/generated/pet-${PET_ID}-photo-1.png`, clarity: 123 },
];

let dir: string;
let petsFile: string;
let generatedDir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "pets-test-"));
  petsFile = join(dir, "pets.json");
  generatedDir = join(dir, "generated");
  await mkdir(generatedDir, { recursive: true });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function samplePet(id: string = PET_ID): Pet {
  return makePet({ id, name: "旺财", photos: PHOTOS, createdAt: 1700000000000 });
}

describe("makePet / findPet", () => {
  it("新宠物含空卡片与动作列表", () => {
    const pet = samplePet();
    expect(pet).toEqual({
      id: PET_ID,
      name: "旺财",
      photos: PHOTOS,
      cards: [],
      actions: [],
      createdAt: 1700000000000,
    });
    expect(pet.baseImage).toBeUndefined();
  });

  it.each([
    { pets: [], id: PET_ID, found: false },
    { pets: [samplePet()], id: PET_ID, found: true },
    { pets: [samplePet()], id: OTHER_ID, found: false },
  ])("findPet 命中判断", ({ pets, id, found }) => {
    expect(findPet(pets, id) !== undefined).toBe(found);
  });
});

describe("hasPendingAction", () => {
  it.each([
    { actions: [], actionId: "nod", want: false },
    {
      actions: [{ actionId: "nod", videoUrl: "/v.mp4" }],
      actionId: "nod",
      want: false,
    },
    {
      actions: [{ actionId: "nod", pendingTaskId: "task-1" }],
      actionId: "nod",
      want: true,
    },
    {
      actions: [{ actionId: "nod", pendingTaskId: "task-1" }],
      actionId: "cute",
      want: false,
    },
  ])("动作 $actionId 的进行中判断", ({ actions, actionId, want }) => {
    const pet = samplePet();
    pet.actions = actions;
    expect(hasPendingAction(pet, actionId)).toBe(want);
  });
});

describe("PET_MEDIA_FILE_RE / petMediaFileName", () => {
  it.each([
    {
      name: "照片",
      path: `/generated/pet-${PET_ID}-photo-1.png`,
      valid: true,
    },
    {
      name: "基准图",
      path: `/generated/pet-${PET_ID}-base-1.jpg`,
      valid: true,
    },
    {
      name: "视频",
      path: `/generated/pet-${PET_ID}-action-2.mp4`,
      valid: true,
    },
    { name: "历史命名不算宠物文件", path: "/generated/123-1.png", valid: false },
    { name: "路径穿越被拒", path: `/generated/pet-${PET_ID}-photo-../../etc.png`, valid: false },
    { name: "非法扩展名被拒", path: `/generated/pet-${PET_ID}-photo-1.gif`, valid: false },
    { name: "缺宠物 id 被拒", path: "/generated/pet-photo-1.png", valid: false },
  ])("$name", ({ path, valid }) => {
    expect(PET_MEDIA_FILE_RE.test(path)).toBe(valid);
    expect(isPetMediaPath(path)).toBe(valid);
  });

  it.each([
    { kind: "photo", seq: 1, ext: "png", want: `pet-${PET_ID}-photo-1.png` },
    { kind: "card", seq: 3, ext: "jpeg", want: `pet-${PET_ID}-card-3.jpeg` },
  ])("petMediaFileName 生成规范文件名", ({ kind, seq, ext, want }) => {
    expect(petMediaFileName(PET_ID, kind as "photo" | "card", seq, ext)).toBe(want);
  });
});

describe("petImageExtension", () => {
  it.each([
    { url: "https://cdn.example.com/a.png?token=1", want: "png" },
    { url: "https://cdn.example.com/a.JPEG", want: "jpg" },
    { url: "https://cdn.example.com/a.webp", want: "webp" },
    { url: "https://cdn.example.com/download", want: "png" },
    { url: "not a url", want: "png" },
  ])("$url => $want", ({ url, want }) => {
    expect(petImageExtension(url)).toBe(want);
  });
});

describe("读写与更新", () => {
  it("文件不存在时返回空数组，损坏或非文件时抛错", async () => {
    expect(await readPets(petsFile)).toEqual([]);
    await writeFile(petsFile, "{bad json", "utf-8");
    await expect(readPets(petsFile)).rejects.toThrow("损坏");
    // 目录不是合法数据文件：EISDIR 不能被当成「暂无宠物」静默吞掉
    await expect(readPets(dir)).rejects.toThrow("读取宠物数据失败");
  });

  it("合法 JSON 但不是数组时视为损坏", async () => {
    for (const shape of ["{}", "null", "123", '"text"']) {
      await writeFile(petsFile, shape, "utf-8");
      await expect(readPets(petsFile)).rejects.toThrow("损坏");
    }
  });

  it("upsertPet 先新增后更新，不重复条目", async () => {
    await upsertPet(samplePet(), petsFile);
    const updated: Pet = { ...samplePet(), name: "小财" };
    await upsertPet(updated, petsFile);
    const pets = await readPets(petsFile);
    expect(pets).toHaveLength(1);
    expect(pets[0].name).toBe("小财");
  });

  it.each([
    {
      name: "设置基准图",
      act: (f: string) => setPetBaseImage(PET_ID, `/generated/pet-${PET_ID}-base-1.png`, f),
      check: (pet: Pet) => expect(pet.baseImage).toBe(`/generated/pet-${PET_ID}-base-1.png`),
    },
    {
      name: "设置职业卡",
      act: (f: string) =>
        setPetCard(
          PET_ID,
          {
            templateId: "football",
            cardUrl: `/generated/pet-${PET_ID}-card-1.png`,
            memeUrl: `/generated/pet-${PET_ID}-meme-1.png`,
          },
          f,
        ),
      check: (pet: Pet) => expect(pet.cards).toHaveLength(1),
    },
    {
      name: "挂载视频任务（新增动作）",
      act: (f: string) => setPetActionTask(PET_ID, "nod", "task-1", 1700, f),
      check: (pet: Pet) =>
        expect(pet.actions).toEqual([
          { actionId: "nod", pendingTaskId: "task-1", taskStartedAt: 1700 },
        ]),
    },
    {
      name: "视频成功挂载并清除任务",
      act: async (f: string) => {
        await setPetActionTask(PET_ID, "nod", "task-1", 1700, f);
        return attachPetActionVideo(PET_ID, "nod", `/generated/pet-${PET_ID}-action-1.mp4`, f);
      },
      check: (pet: Pet) =>
        expect(pet.actions[0]).toEqual({
          actionId: "nod",
          videoUrl: `/generated/pet-${PET_ID}-action-1.mp4`,
        }),
    },
    {
      name: "任务失败清除后保留报错",
      act: async (f: string) => {
        await setPetActionTask(PET_ID, "nod", "task-1", 1700, f);
        return clearPetActionTask(PET_ID, "nod", f, "视频生成失败");
      },
      check: (pet: Pet) =>
        expect(pet.actions[0]).toEqual({
          actionId: "nod",
          error: "视频生成失败",
        }),
    },
  ])("$name", async ({ act, check }) => {
    await upsertPet(samplePet(), petsFile);
    expect(await act(petsFile)).toBe(true);
    const pets = await readPets(petsFile);
    check(findPet(pets, PET_ID)!);
  });

  it("目标宠物不存在时所有更新返回 false 且不写文件", async () => {
    await upsertPet(samplePet(), petsFile);
    const before = await readFile(petsFile, "utf-8");
    expect(await setPetBaseImage(OTHER_ID, "/x.png", petsFile)).toBe(false);
    expect(await setPetCard(OTHER_ID, { templateId: "x", cardUrl: "a", memeUrl: "b" }, petsFile)).toBe(false);
    expect(await setPetActionTask(OTHER_ID, "nod", "t", 1, petsFile)).toBe(false);
    expect(await attachPetActionVideo(OTHER_ID, "nod", "v", petsFile)).toBe(false);
    expect(await clearPetActionTask(OTHER_ID, "nod", petsFile)).toBe(false);
    expect(await readFile(petsFile, "utf-8")).toBe(before);
  });
});

describe("localPetFileToDataUrl", () => {
  it("本地宠物文件转 Data URL，非法路径抛错", async () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    await writeFile(join(generatedDir, `pet-${PET_ID}-photo-1.png`), bytes);
    expect(
      await localPetFileToDataUrl(`/generated/pet-${PET_ID}-photo-1.png`, generatedDir),
    ).toBe(`data:image/png;base64,${bytes.toString("base64")}`);
    await expect(localPetFileToDataUrl("/generated/123-1.png", generatedDir)).rejects.toThrow(
      "不合法",
    );
    await expect(
      localPetFileToDataUrl(`/generated/pet-${PET_ID}-photo-9.png`, generatedDir),
    ).rejects.toThrow("不存在");
  });
});

describe("宠物动作轮询派生纯函数", () => {
  describe("isPetActionFinalized 幂等判断", () => {
    it.each([
      { name: "无任务无视频", state: { actionId: "nod" }, want: false },
      {
        name: "有任务无视频",
        state: { actionId: "nod", pendingTaskId: "t" },
        want: false,
      },
      {
        name: "有视频无任务（已定稿）",
        state: { actionId: "nod", videoUrl: "/v.mp4" },
        want: true,
      },
      {
        name: "有视频又有任务（重生成中）不算定稿",
        state: { actionId: "nod", videoUrl: "/v.mp4", pendingTaskId: "t" },
        want: false,
      },
    ])("$name", ({ state, want }) => {
      expect(isPetActionFinalized(state as PetActionState)).toBe(want);
    });
  });

  describe("isPetActionTaskTimedOut 超时判断", () => {
    const now = 1_700_010_000;
    it.each([
      { name: "无任务不超时", state: { actionId: "nod" }, want: false },
      {
        name: "无 startedAt 不超时",
        state: { actionId: "nod", pendingTaskId: "t" },
        want: false,
      },
      {
        name: "任务刚开始不超时",
        state: { actionId: "nod", pendingTaskId: "t", taskStartedAt: now },
        want: false,
      },
      {
        name: "恰好等于上限不超时",
        state: {
          actionId: "nod",
          pendingTaskId: "t",
          taskStartedAt: now - VIDEO_POLL_TIMEOUT_MS,
        },
        want: false,
      },
      {
        name: "超过上限才超时",
        state: {
          actionId: "nod",
          pendingTaskId: "t",
          taskStartedAt: now - VIDEO_POLL_TIMEOUT_MS - 1,
        },
        want: true,
      },
      {
        name: "startedAt 非有限数不超时（防误杀）",
        state: {
          actionId: "nod",
          pendingTaskId: "t",
          taskStartedAt: Number.NaN,
        },
        want: false,
      },
    ])("$name", ({ state, want }) => {
      expect(isPetActionTaskTimedOut(state as PetActionState, now)).toBe(want);
    });
  });
});

describe("宠物生命周期：媒体收集 / 删除 / 改名 / 补照片", () => {
  it.each([
    { name: "新宠物无媒体", pet: { ...samplePet(), photos: [] }, want: [] },
    {
      name: "照片+基准图+职业卡+表情+动作视频",
      pet: {
        ...samplePet(),
        baseImage: `/generated/pet-${PET_ID}-base-1.png`,
        cards: [
          {
            templateId: "football",
            cardUrl: `/generated/pet-${PET_ID}-card-1.png`,
            memeUrl: `/generated/pet-${PET_ID}-meme-1.png`,
          },
        ],
        actions: [{ actionId: "nod", videoUrl: `/generated/pet-${PET_ID}-action-1.mp4` }],
      },
      want: [
        `pet-${PET_ID}-photo-1.png`,
        `pet-${PET_ID}-base-1.png`,
        `pet-${PET_ID}-card-1.png`,
        `pet-${PET_ID}-meme-1.png`,
        `pet-${PET_ID}-action-1.mp4`,
      ],
    },
    {
      name: "非本系统路径被排除",
      pet: {
        ...samplePet(),
        photos: [{ url: "https://cdn.example.com/photo.png", clarity: 1 }],
        baseImage: "/generated/123-1.png",
      },
      want: [],
    },
  ])("$name", ({ pet, want }) => {
    expect(collectPetMediaFileNames(pet)).toEqual(want);
  });

  it("deletePet 移除条目并清理媒体，不误删其他宠物的文件", async () => {
    await upsertPet(samplePet(), petsFile);
    await upsertPet(samplePet(OTHER_ID), petsFile);
    const own = `pet-${PET_ID}-photo-1.png`;
    const other = `pet-${OTHER_ID}-photo-1.png`;
    await writeFile(join(generatedDir, own), "a");
    await writeFile(join(generatedDir, other), "b");

    expect(await deletePet(PET_ID, petsFile, generatedDir)).toBe(true);
    expect((await readPets(petsFile)).map((p) => p.id)).toEqual([OTHER_ID]);
    await expect(readFile(join(generatedDir, own), "utf-8")).rejects.toThrow();
    expect(await readFile(join(generatedDir, other), "utf-8")).toBe("b");
  });

  it("deletePet 连带清理引用该宠物的合照记录与媒体", async () => {
    await upsertPet(samplePet(), petsFile);
    const groupsFile = join(dirname(petsFile), "pet-groups.json");
    await appendGroup(
      makeGroup({
        id: "g1",
        createdAt: 1,
        petIds: [PET_ID, OTHER_ID],
        mode: "photo",
        imageUrl: "/generated/group-g1-1.png",
        prompt: "合照",
      }),
      groupsFile,
    );
    await writeFile(join(generatedDir, "group-g1-1.png"), "group");

    expect(await deletePet(PET_ID, petsFile, generatedDir)).toBe(true);
    expect(await readGroups(groupsFile)).toEqual([]);
    await expect(readFile(join(generatedDir, "group-g1-1.png"))).rejects.toThrow();
  });

  it("deletePet 条目不存在返回 false 且不写文件", async () => {
    await upsertPet(samplePet(), petsFile);
    const before = await readFile(petsFile, "utf-8");
    expect(await deletePet(OTHER_ID, petsFile, generatedDir)).toBe(false);
    expect(await readFile(petsFile, "utf-8")).toBe(before);
  });

  it("setPetName / addPetPhotos 更新条目且目标不存在返回 false", async () => {
    await upsertPet(samplePet(), petsFile);
    expect(await setPetName(PET_ID, "小财", petsFile)).toBe(true);
    const photo: PetPhoto = {
      url: `/generated/pet-${PET_ID}-photo-2.png`,
      clarity: 200,
    };
    expect(await addPetPhotos(PET_ID, [photo], petsFile)).toBe(true);
    const pet = findPet(await readPets(petsFile), PET_ID)!;
    expect(pet.name).toBe("小财");
    expect(pet.photos).toHaveLength(2);
    expect(pet.photos[1]).toEqual(photo);
    expect(await setPetName(OTHER_ID, "x", petsFile)).toBe(false);
    expect(await addPetPhotos(OTHER_ID, [photo], petsFile)).toBe(false);
  });
});

describe("recordPetView 分享页浏览量", () => {
  it.each([
    { name: "首次浏览从 0 起算", initialViews: undefined, times: 1, want: 1 },
    { name: "多次浏览累加", initialViews: 3, times: 2, want: 5 },
  ])("$name", async ({ initialViews, times, want }) => {
    const pet = samplePet();
    if (initialViews !== undefined) {
      pet.views = initialViews;
    }
    await upsertPet(pet, petsFile);
    for (let i = 0; i < times; i++) {
      expect(await recordPetView(PET_ID, petsFile)).toBe(true);
    }
    expect(findPet(await readPets(petsFile), PET_ID)!.views).toBe(want);
  });

  it("目标不存在返回 false 且不写文件", async () => {
    await upsertPet(samplePet(), petsFile);
    const before = await readFile(petsFile, "utf-8");
    expect(await recordPetView(OTHER_ID, petsFile)).toBe(false);
    expect(await readFile(petsFile, "utf-8")).toBe(before);
  });
});

describe("isPetBusy 互斥忙碌判断", () => {
  const idle = {
    busyKey: "",
    batch: false,
    managing: false,
    addingPhotos: false,
  };
  it.each([
    { name: "空闲可操作", flags: idle, want: false },
    {
      name: "单个生成进行中",
      flags: { ...idle, busyKey: "football-card" },
      want: true,
    },
    {
      name: "批量进行中但单次 busyKey 已清空的间隙仍需禁用",
      flags: { ...idle, batch: true },
      want: true,
    },
    { name: "改名/删除进行中", flags: { ...idle, managing: true }, want: true },
    { name: "补充照片进行中", flags: { ...idle, addingPhotos: true }, want: true },
  ])("$name", ({ flags, want }) => {
    expect(isPetBusy(flags)).toBe(want);
  });
});
