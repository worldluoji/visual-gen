import { describe, expect, it } from "vitest";
import type { GeneratedImage, HistoryEntry } from "./storage";
import { deriveActiveVideoTasks, videoKey } from "./video-tasks";

function makeEntry(id: string, images: GeneratedImage[]): HistoryEntry {
  return {
    id,
    createdAt: 1,
    prompt: "cat",
    model: "MiniMax-H3-Image" as HistoryEntry["model"],
    aspectRatio: "1:1" as HistoryEntry["aspectRatio"],
    n: 1,
    images,
    failedCount: 0,
  };
}

const base: GeneratedImage = {
  localUrl: "/generated/1-1.png",
  remoteUrl: "https://example.com/1.png",
};

describe("videoKey", () => {
  it("拼出 历史ID:图片序号", () => {
    expect(videoKey("h1", 2)).toBe("h1:2");
  });
});

describe("deriveActiveVideoTasks", () => {
  const cases: {
    name: string;
    history: HistoryEntry[];
    local: Record<string, ReturnType<typeof deriveActiveVideoTasks>[string]>;
    wantKeys: string[];
  }[] = [
    {
      name: "有待处理任务且无旧视频：恢复轮询",
      history: [
        makeEntry("h1", [{ ...base, pendingVideo: { taskId: "t1", startedAt: 10 } }]),
      ],
      local: {},
      wantKeys: ["h1:0"],
    },
    {
      name: "重生成时已有旧视频：仍恢复新任务轮询",
      history: [
        makeEntry("h1", [
          {
            ...base,
            videoUrl: "/generated/1-1.mp4",
            pendingVideo: { taskId: "t2", startedAt: 20 },
          },
        ]),
      ],
      local: {},
      wantKeys: ["h1:0"],
    },
    {
      name: "已完成且无待处理任务：不恢复",
      history: [makeEntry("h1", [{ ...base, videoUrl: "/generated/1-1.mp4" }])],
      local: {},
      wantKeys: [],
    },
    {
      name: "本机状态覆盖历史派生状态",
      history: [
        makeEntry("h1", [{ ...base, pendingVideo: { taskId: "t3", startedAt: 30 } }]),
      ],
      local: {
        "h1:0": {
          phase: "error",
          historyId: "h1",
          imageIndex: 0,
          error: "失败",
        },
      },
      wantKeys: ["h1:0"],
    },
    {
      name: "多条目分别派生，不互相覆盖",
      history: [
        makeEntry("h1", [{ ...base, pendingVideo: { taskId: "a", startedAt: 1 } }]),
        makeEntry("h2", [{ ...base, pendingVideo: { taskId: "b", startedAt: 2 } }]),
      ],
      local: {},
      wantKeys: ["h1:0", "h2:0"],
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const tasks = deriveActiveVideoTasks(c.history, c.local);
      expect(Object.keys(tasks).sort()).toEqual(c.wantKeys.sort());
      for (const [key, task] of Object.entries(tasks)) {
        expect(task.historyId).toBe(key.split(":")[0]);
        expect(task.imageIndex).toBe(Number(key.split(":")[1]));
      }
    });
  }

  it("派生任务携带 taskId 与 startedAt", () => {
    const tasks = deriveActiveVideoTasks(
      [makeEntry("h1", [{ ...base, pendingVideo: { taskId: "t9", startedAt: 99 } }])],
      {},
    );
    expect(tasks["h1:0"]).toMatchObject({
      phase: "generating",
      taskId: "t9",
      startedAt: 99,
    });
  });
});
