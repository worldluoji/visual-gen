import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquirePetQuota, releasePetQuota } from "./pet-quota";
import { MAX_CONCURRENT_GENERATIONS } from "./usage-limits";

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

  it("同一 tick 的并发请求最多只放行并发上限个", async () => {
    const results = await Promise.all(
      Array.from({ length: MAX_CONCURRENT_GENERATIONS + 1 }, () =>
        acquirePetQuota("images", 0),
      ),
    );
    const granted = results.filter((r) => r.ok);
    try {
      // 并发请求必须同步占槽；若先 await 再占槽，全部请求都会通过检查
      expect(granted).toHaveLength(MAX_CONCURRENT_GENERATIONS);
      expect(results.filter((r) => !r.ok)).toHaveLength(1);
    } finally {
      granted.forEach(() => releasePetQuota());
    }
  });
});
