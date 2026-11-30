import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquirePetQuota, releasePetQuota } from "./pet-quota";

type Step = "acquire" | "release";

describe("宠物生成并发配额", () => {
  const originalKey = process.env.MINIMAX_API_KEY;

  beforeEach(() => {
    process.env.MINIMAX_API_KEY = "test-key";
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.MINIMAX_API_KEY;
    } else {
      process.env.MINIMAX_API_KEY = originalKey;
    }
  });

  // count=0 保证每日额度检查不会干扰并发计数
  const cases: { name: string; steps: Step[]; want: boolean[] }[] = [
    {
      name: "第三次并发被拒绝",
      steps: ["acquire", "acquire", "acquire"],
      want: [true, true, false],
    },
    {
      name: "释放后可重新获取",
      steps: ["acquire", "acquire", "release", "release", "acquire"],
      want: [true, true, true],
    },
    {
      name: "释放一个槽位后仍可再获取一个",
      steps: ["acquire", "release", "acquire", "acquire", "acquire"],
      want: [true, true, true, false],
    },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      const got: boolean[] = [];
      let held = 0;
      for (const step of c.steps) {
        if (step === "release" && held > 0) {
          releasePetQuota();
          held--;
          continue;
        }
        const result = await acquirePetQuota("images", 0);
        got.push(result.ok);
        if (result.ok) {
          held++;
        }
      }
      expect(got).toEqual(c.want);
      while (held > 0) {
        releasePetQuota();
        held--;
      }
    });
  }
});
