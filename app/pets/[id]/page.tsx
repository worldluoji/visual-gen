"use client";

import Link from "next/link";
import { use } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { VIDEO_POLL_INTERVAL_MS } from "@/lib/video";
import {
  PET_ACTIONS,
  PET_PROFESSIONS,
  PRELOAD_ACTIONS,
  memeCaption,
} from "@/lib/pet-templates";
import type { Pet } from "@/lib/pet-types";
import { MemeCard } from "../meme-card";

export default function PetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [pet, setPet] = useState<Pet | null>(null);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const preloadStarted = useRef(false);

  const refresh = useCallback(() => {
    fetch("/api/pets")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("加载失败"))))
      .then((data: { pets: Pet[] }) => {
        setPet(data.pets.find((p) => p.id === id) ?? null);
      })
      .catch(() => setError("加载宠物数据失败"));
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);

  const startAction = useCallback(
    async (actionId: string): Promise<boolean> => {
      setBusyKey(`action-${actionId}`);
      setError("");
      try {
        const res = await fetch(`/api/pets/${id}/actions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actionId }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "创建视频任务失败");
        }
        refresh();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "创建视频任务失败");
        return false;
      } finally {
        setBusyKey("");
      }
    },
    [id, refresh],
  );

  // 基准图就绪后自动预生成三个动作（点头 / 卖萌 / 招手）
  useEffect(() => {
    if (!pet?.baseImage || preloadStarted.current) {
      return;
    }
    preloadStarted.current = true;
    void (async () => {
      for (const action of PRELOAD_ACTIONS) {
        const state = pet.actions.find((a) => a.actionId === action.id);
        if (state?.videoUrl || state?.pendingTaskId) {
          continue;
        }
        // 额度耗尽等失败时停止后续预生成，避免连续报错覆盖提示
        if (!(await startAction(action.id))) {
          break;
        }
      }
    })();
  }, [pet, startAction]);

  // 轮询进行中的动作视频，完成后刷新宠物数据
  useEffect(() => {
    const pending = pet?.actions.filter((a) => a.pendingTaskId) ?? [];
    if (pending.length === 0) {
      return;
    }
    const timer = setInterval(() => {
      void (async () => {
        let changed = false;
        for (const state of pending) {
          try {
            const res = await fetch(
              `/api/pets/${id}/actions?actionId=${encodeURIComponent(state.actionId)}`,
            );
            const data = await res.json();
            if (res.ok && (data.status === "Success" || data.status === "Fail")) {
              changed = true;
            }
          } catch {
            // 单次轮询失败不影响下一次
          }
        }
        if (changed) {
          refresh();
        }
      })();
    }, VIDEO_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [pet, id, refresh]);

  async function generate(kind: "base" | "card" | "meme", templateId = "") {
    const key = kind === "base" ? "base" : `${templateId}-${kind}`;
    setBusyKey(key);
    setError("");
    try {
      const path =
        kind === "base"
          ? `/api/pets/${id}/base`
          : `/api/pets/${id}/cards`;
      const body =
        kind === "base" ? {} : { templateId, variant: kind };
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "生成失败");
      }
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败");
    } finally {
      setBusyKey("");
    }
  }

  if (!pet) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <p className="text-sm text-zinc-500">{error || "加载中…"}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{pet.name} · AI 分身</h1>
        <div className="flex gap-4 text-sm">
          <Link href="/pets" className="text-zinc-500 hover:underline">我的宠物</Link>
          <Link href={`/share/${id}`} className="text-blue-600 hover:underline">分享页 →</Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </div>
      )}

      <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="text-lg font-medium">基准形象</h2>
        {pet.baseImage ? (
          <img
            src={pet.baseImage}
            alt={`${pet.name}的基准形象`}
            className="aspect-square w-full max-w-xs rounded-lg object-cover"
          />
        ) : (
          <button
            type="button"
            onClick={() => generate("base")}
            disabled={busyKey === "base"}
            className="w-fit rounded-lg bg-black px-4 py-2 text-sm text-white disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {busyKey === "base" ? "生成中…（约 1 分钟）" : "生成基准形象"}
          </button>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">职业卡 · 表情包</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {PET_PROFESSIONS.map((p) => {
            const card = pet.cards.find((c) => c.templateId === p.id);
            return (
              <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{p.name}</span>
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => generate("card", p.id)}
                      disabled={!pet.baseImage || busyKey !== ""}
                      className="text-blue-600 hover:underline disabled:opacity-40"
                    >
                      {busyKey === `${p.id}-card` ? "生成中…" : card?.cardUrl ? "重做卡片" : "生成卡片"}
                    </button>
                    <button
                      type="button"
                      onClick={() => generate("meme", p.id)}
                      disabled={!pet.baseImage || busyKey !== ""}
                      className="text-blue-600 hover:underline disabled:opacity-40"
                    >
                      {busyKey === `${p.id}-meme` ? "生成中…" : card?.memeUrl ? "重做表情" : "生成表情包"}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {card?.cardUrl ? (
                    <img src={card.cardUrl} alt={`${pet.name}的${p.name}职业卡`} className="aspect-square w-full rounded-lg object-cover" />
                  ) : (
                    <div className="flex aspect-square items-center justify-center rounded-lg border border-dashed text-xs text-zinc-400">职业卡</div>
                  )}
                  {card?.memeUrl ? (
                    <MemeCard
                      src={card.memeUrl}
                      caption={memeCaption(pet.name, p.name)}
                      fileName={`${pet.name}-${p.name}-表情包.png`}
                    />
                  ) : (
                    <div className="flex aspect-square items-center justify-center rounded-lg border border-dashed text-xs text-zinc-400">表情包</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">动作小剧场</h2>
        <p className="text-xs text-zinc-500">建好基准形象后自动生成点头、卖萌、招手；其余可点按钮生成。</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {PET_ACTIONS.map((action) => {
            const state = pet.actions.find((a) => a.actionId === action.id);
            return (
              <div key={action.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{action.name}</span>
                  <button
                    type="button"
                    onClick={() => startAction(action.id)}
                    disabled={!pet.baseImage || Boolean(state?.pendingTaskId) || busyKey !== ""}
                    className="text-xs text-blue-600 hover:underline disabled:opacity-40"
                  >
                    {busyKey === `action-${action.id}`
                      ? "提交中…"
                      : state?.pendingTaskId
                        ? "生成中…"
                        : state?.videoUrl
                          ? "重做"
                          : "生成"}
                  </button>
                </div>
                {state?.videoUrl ? (
                  <video src={state.videoUrl} controls playsInline className="w-full rounded-lg bg-black" />
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed text-xs text-zinc-400">
                    {state?.error ?? (state?.pendingTaskId ? "视频生成中，稍后刷新…" : "尚未生成")}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
