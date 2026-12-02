"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use } from "react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { VIDEO_POLL_INTERVAL_MS } from "@/lib/video";
import {
  PET_ACTIONS,
  PET_CUSTOM_PROMPT_MAX_LENGTH,
  PET_PROFESSIONS,
  PET_SEASONAL_PROFESSIONS,
  PRELOAD_ACTIONS,
  memeCaption,
} from "@/lib/pet-templates";
import { MEME_CAPTION_MAX_LENGTH, normalizeMemeCaption } from "@/lib/pet-caption";
import { scoreDataUrl } from "@/lib/pet-clarity-browser";
import { PET_NAME_MAX_LENGTH, isPetBusy, type Pet } from "@/lib/pet-types";
import { CopyLinkButton } from "@/components/copy-link-button";
import { LightboxImage } from "@/components/lightbox-image";
import {
  ArrowLeftIcon,
  CameraIcon,
  ExternalIcon,
  FilmIcon,
  ImageIcon,
  PawIcon,
  RefreshIcon,
  SparkIcon,
  SpinnerIcon,
  TrashIcon,
  WandIcon,
} from "@/components/icons";
import { MemeCard } from "../meme-card";

type Tab = "overview" | "cards" | "memes" | "actions";

const TABS = [
  {
    id: "overview",
    label: "总览",
    icon: SparkIcon,
    desc: "查看基准形象与整体创作进度。",
  },
  {
    id: "cards",
    label: "职业卡",
    icon: ImageIcon,
    desc: "六个职业模板，一键生成专属卡片。",
  },
  {
    id: "memes",
    label: "表情包",
    icon: CameraIcon,
    desc: "夸张表情加中文文案，下载即玩。",
  },
  {
    id: "actions",
    label: "动作小剧场",
    icon: FilmIcon,
    desc: "点头、卖萌、招手，让分身动起来。",
  },
] as const;

export default function PetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [pet, setPet] = useState<Pet | null>(null);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [managing, setManaging] = useState(false);
  const [addingPhotos, setAddingPhotos] = useState(false);
  const [batch, setBatch] = useState<{
    kind: "card" | "meme";
    done: number;
    total: number;
  } | null>(null);
  // 表情包文案仅在下载时合成，纯客户端草稿，不需要入库
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  // 自定义模板描述草稿：生成时随请求发送，不写入宠物记录
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [templateSet, setTemplateSet] = useState<"core" | "seasonal">("core");
  const activeProfessions =
    templateSet === "core" ? PET_PROFESSIONS : PET_SEASONAL_PROFESSIONS;
  const preloadStarted = useRef(false);

  const refresh = useCallback(() => {
    fetch("/api/pets")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("加载失败"))))
      .then((data: { pets: Pet[] }) => {
        setPet(data.pets.find((p) => p.id === id) ?? null);
        setError("");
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

  async function generate(
    kind: "base" | "card" | "meme",
    templateId = "",
  ): Promise<boolean> {
    const key = kind === "base" ? "base" : `${templateId}-${kind}`;
    setBusyKey(key);
    setError("");
    try {
      const path =
        kind === "base"
          ? `/api/pets/${id}/base`
          : `/api/pets/${id}/cards`;
      const customPrompt =
        kind === "base" ? "" : (promptDrafts[templateId] ?? "").trim();
      const body =
        kind === "base"
          ? {}
          : {
              templateId,
              variant: kind,
              ...(customPrompt ? { customPrompt } : {}),
            };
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
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成失败");
      return false;
    } finally {
      setBusyKey("");
    }
  }

  async function generateAll(kind: "card" | "meme") {
    const targets = activeProfessions.filter((p) => {
      const card = pet?.cards.find((c) => c.templateId === p.id);
      return kind === "card" ? !card?.cardUrl : !card?.memeUrl;
    });
    if (targets.length === 0) {
      setError(kind === "card" ? "职业卡已全部生成" : "表情包已全部生成");
      return;
    }
    setError("");
    setBatch({ kind, done: 0, total: targets.length });
    let completed = 0;
    for (const profession of targets) {
      // 额度耗尽等失败时停止，避免连续报错覆盖提示
      if (!(await generate(kind, profession.id))) {
        break;
      }
      completed++;
      setBatch((prev) => (prev ? { ...prev, done: completed } : prev));
    }
    setBatch(null);
    refresh();
  }

  async function patchPet(body: Record<string, unknown>): Promise<boolean> {
    setError("");
    setManaging(true);
    try {
      const res = await fetch(`/api/pets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "更新失败");
      }
      refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失败");
      return false;
    } finally {
      setManaging(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`删除「${pet?.name ?? "这只宠物"}」及其全部图片与视频？不可恢复。`)) {
      return;
    }
    setError("");
    setManaging(true);
    try {
      const res = await fetch(`/api/pets/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "删除失败");
      }
      router.push("/pets");
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
      setManaging(false);
    }
  }

  async function handleAddPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) {
      return;
    }
    setError("");
    setAddingPhotos(true);
    try {
      const uploaded = await Promise.all(
        files.map(async (file) => {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error(`读取 ${file.name} 失败`));
            reader.readAsDataURL(file);
          });
          return { dataUrl, score: await scoreDataUrl(dataUrl) };
        }),
      );
      await patchPet({
        photos: uploaded.map((u) => u.dataUrl),
        clarity: uploaded.map((u) => u.score),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "补充照片失败");
    } finally {
      setAddingPhotos(false);
    }
  }

  if (!pet) {
    return (
      <main className="page-shell">
        <div className="panel panel-pad flex items-center gap-3 text-sm text-muted">
          <span className="spin-slow inline-flex text-accent">
            <SpinnerIcon />
          </span>
          {error || "加载中…"}
        </div>
      </main>
    );
  }

  // 批量生成在两次请求间会短暂清空 busyKey，必须把 batch 一并纳入，
  // 否则间隙里点单张按钮会并发覆盖（重复计费 / 状态错乱）
  const busy = isPetBusy({
    busyKey,
    batch: batch !== null,
    managing,
    addingPhotos,
  });
  const activeIds = activeProfessions.map((p) => p.id);
  const cardCount = pet.cards.filter((c) => c.cardUrl && activeIds.includes(c.templateId)).length;
  const memeCount = pet.cards.filter((c) => c.memeUrl && activeIds.includes(c.templateId)).length;
  const videoCount = pet.actions.filter((a) => a.videoUrl).length;
  const pendingCount = pet.actions.filter((a) => a.pendingTaskId).length;
  const stats = [
    { value: cardCount, label: "职业卡", icon: ImageIcon },
    { value: memeCount, label: "表情包", icon: CameraIcon },
    { value: videoCount, label: "动作视频", icon: FilmIcon },
  ];

  return (
    <main className="page-shell">
      <section className="fade-up flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <Link href="/pets" className="icon-link w-fit">
            <ArrowLeftIcon /> 返回宠物列表
          </Link>
          <span className="eyebrow">AI Avatar Studio</span>
          <h1 className="hero-title">
            {pet.name}
            <span className="ml-2 align-middle text-base font-normal tracking-normal text-muted">
              · AI 分身
            </span>
          </h1>
          <p className="hero-subtitle">
            基准形象是所有内容的起点。生成之后，职业卡、表情包与动作视频都会沿用同一套风格。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refresh()}
            className="btn btn-icon"
            aria-label="刷新宠物数据"
            title="刷新"
          >
            <RefreshIcon />
          </button>
          {editingName ? (
            <>
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={PET_NAME_MAX_LENGTH}
                aria-label="宠物名字"
                className="field max-w-40"
              />
              <button
                type="button"
                onClick={() => {
                  void patchPet({ name: nameDraft.trim() }).then((ok) => {
                    if (ok) {
                      setEditingName(false);
                    }
                  });
                }}
                disabled={busy || nameDraft.trim() === ""}
                className="btn btn-primary btn-sm"
              >
                保存
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className="btn btn-secondary btn-sm"
              >
                取消
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNameDraft(pet.name);
                setEditingName(true);
              }}
              disabled={busy}
              className="btn btn-secondary btn-sm"
            >
              编辑名字
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={busy}
            className="btn btn-danger btn-sm"
          >
            <TrashIcon style={{ fontSize: "0.8rem" }} /> 删除
          </button>
          <CopyLinkButton path={`/share/${id}`} />
          <Link href={`/share/${id}`} className="btn btn-secondary btn-sm">
            <ExternalIcon /> 打开分享页
          </Link>
        </div>
      </section>

      {error && (
        <div role="alert" className="toast toast-error mt-6 fade-up">
          <SpinnerIcon style={{ fontSize: "1.05rem", flexShrink: 0 }} />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      <div className="tabs mt-8 fade-up" role="tablist" aria-label="分身内容">
        {TABS.map(({ id: tabId, label, icon: TabIcon }) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={tab === tabId}
            onClick={() => setTab(tabId)}
            className={`tab${tab === tabId ? " tab-active" : ""}`}
          >
            <TabIcon style={{ fontSize: "0.9rem" }} />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-6" role="tabpanel">
        {tab === "overview" && (
          <>
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
              <div className="panel panel-pad flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="section-title">基准形象</h2>
                  {pet.baseImage && <span className="badge badge-success">已就绪</span>}
                </div>
                {pet.baseImage ? (
                  <>
                    <LightboxImage
                      src={pet.baseImage}
                      alt={`${pet.name}的基准形象`}
                      className="aspect-square w-full"
                      caption={`${pet.name} · 基准形象`}
                    />
                    <p className="text-xs leading-relaxed text-muted">
                      所有职业卡与视频都基于这张形象生成，点击图片可放大查看。
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void generate("base")}
                        disabled={busy}
                        className="btn btn-secondary btn-sm"
                      >
                        {busyKey === "base" ? (
                          <SpinnerIcon className="spin-slow" />
                        ) : (
                          <RefreshIcon />
                        )}
                        {busyKey === "base" ? "重做中…" : "重做基准形象"}
                      </button>
                      <label
                        className={`btn btn-secondary btn-sm ${busy ? "pointer-events-none opacity-50" : ""}`}
                      >
                        <ImageIcon />
                        {addingPhotos ? "补充中…" : "补充照片"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          onChange={(e) => void handleAddPhotos(e)}
                          className="hidden"
                          disabled={busy}
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="empty-state">
                    <span className="empty-state-icon">
                      <WandIcon style={{ fontSize: "1.35rem" }} />
                    </span>
                    <span>基准形象还没生成，先让 AI 认识一下它吧。</span>
                    <button
                      type="button"
                      onClick={() => void generate("base")}
                      disabled={busy}
                      className="btn btn-primary btn-sm"
                    >
                      {busyKey === "base" ? (
                        <>
                          <SpinnerIcon className="spin-slow" /> 生成中…
                        </>
                      ) : (
                        <>
                          <SparkIcon /> 生成基准形象
                        </>
                      )}
                    </button>
                    <span className="text-xs text-faint">约需 1 分钟</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-4">
                <div className="panel panel-pad">
                  <h2 className="section-title">创作进度</h2>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    {stats.map(({ value, label, icon: StatIcon }) => (
                      <div key={label} className="stat">
                        <span className="stat-value">{value}</span>
                        <span className="stat-label">
                          <StatIcon style={{ fontSize: "0.7rem" }} /> {label}
                        </span>
                      </div>
                    ))}
                  </div>
                  {pendingCount > 0 && (
                    <p className="mt-3 text-xs text-muted">
                      还有 {pendingCount} 个视频正在生成，完成后会自动刷新。
                    </p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {TABS.filter((t) => t.id !== "overview").map(
                    ({ id: tabId, label, icon: QuickIcon, desc }) => (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => setTab(tabId as Tab)}
                        className="generation-card text-left"
                      >
                        <span className="flex items-center gap-2 text-sm font-semibold">
                          <QuickIcon style={{ color: "var(--accent)" }} />
                          {label}
                        </span>
                        <span className="text-xs leading-relaxed text-muted">{desc}</span>
                        <span className="icon-link">
                          去创作 <ArrowLeftIcon className="rotate-180" />
                        </span>
                      </button>
                    ),
                  )}
                </div>

                <div className="panel panel-pad">
                  <h3 className="text-sm font-semibold">一致性小提示</h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    职业卡与表情包分别独立生成，视频以基准图为首帧。想要更像它，可以「补充照片」后「重做基准形象」。目前只保证神似，不做像素级微调。
                  </p>
                </div>
              </div>
            </div>
          </>
        )}

        {(tab === "cards" || tab === "memes") && (
          <section className="flex flex-col gap-4">
            <div className="panel-header !mb-0">
              <div className="flex flex-col gap-1">
                <h2 className="section-title">
                  {tab === "cards" ? "职业卡" : "表情包"}
                </h2>
                <p className="section-subtitle">
                  {tab === "cards"
                    ? "常规职业与节日主题十二个模板，每张卡片独立生成；点击图片可放大。"
                    : "夸张表情版加中文文案，可直接下载分享。"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void generateAll(tab === "cards" ? "card" : "meme")
                  }
                  disabled={busy || !pet.baseImage}
                  className="btn btn-primary btn-sm"
                >
                  {batch ? (
                    <SpinnerIcon className="spin-slow" />
                  ) : (
                    <SparkIcon />
                  )}
                  {batch
                    ? `批量生成中 ${batch.done}/${batch.total}`
                    : `一键生成全部${tab === "cards" ? "职业卡" : "表情包"}`}
                </button>
                <span className="badge badge-neutral">
                  {tab === "cards" ? cardCount : memeCount} / {activeProfessions.length}
                </span>
              </div>
            </div>

            <div className="tabs w-fit">
              <button
                type="button"
                onClick={() => setTemplateSet("core")}
                className={`tab ${templateSet === "core" ? "tab-active" : ""}`}
              >
                常规职业
              </button>
              <button
                type="button"
                onClick={() => setTemplateSet("seasonal")}
                className={`tab ${templateSet === "seasonal" ? "tab-active" : ""}`}
              >
                节日主题
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {activeProfessions.map((p) => {
                const card = pet.cards.find((c) => c.templateId === p.id);
                const canGenerate = Boolean(pet.baseImage) && !busy;
                return (
                  <div key={p.id} className="generation-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{p.name}</span>
                      <span className="badge badge-neutral">
                        {tab === "cards"
                          ? card?.cardUrl
                            ? "已生成"
                            : "未生成"
                          : card?.memeUrl
                            ? "已生成"
                            : "未生成"}
                      </span>
                    </div>

                    <input
                      value={promptDrafts[p.id] ?? ""}
                      onChange={(e) =>
                        setPromptDrafts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      maxLength={PET_CUSTOM_PROMPT_MAX_LENGTH}
                      placeholder="自定义生成描述（可选，留空用模板）"
                      aria-label={`${p.name} 自定义生成描述`}
                      className="field text-xs"
                    />

                    {tab === "cards" ? (
                      <div className="grid grid-cols-2 gap-2">
                        {card?.cardUrl ? (
                          <LightboxImage
                            src={card.cardUrl}
                            alt={`${pet.name}的${p.name}职业卡`}
                            className="aspect-square w-full"
                          />
                        ) : (
                          <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed text-xs text-faint">
                            职业卡
                          </div>
                        )}
                        {card?.memeUrl ? (
                          <LightboxImage
                            src={card.memeUrl}
                            alt={`${pet.name}的${p.name}表情原图`}
                            className="aspect-square w-full"
                          />
                        ) : (
                          <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed text-xs text-faint">
                            表情原图
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2">
                        <input
                          value={captionDrafts[p.id] ?? ""}
                          onChange={(e) =>
                            setCaptionDrafts((prev) => ({
                              ...prev,
                              [p.id]: e.target.value,
                            }))
                          }
                          maxLength={MEME_CAPTION_MAX_LENGTH}
                          placeholder={memeCaption(pet.name, p.name)}
                          aria-label={`${p.name} 表情包文案`}
                          className="field text-xs"
                        />
                        {card?.memeUrl ? (
                          <MemeCard
                            src={card.memeUrl}
                            caption={normalizeMemeCaption(
                              captionDrafts[p.id] ?? "",
                              memeCaption(pet.name, p.name),
                            )}
                            fileName={`${pet.name}-${p.name}-表情包.png`}
                          />
                        ) : (
                          <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed text-xs text-faint">
                            表情包
                          </div>
                        )}
                      </div>
                    )}

                    <div className="card-actions">
                      {tab === "cards" && (
                        <button
                          type="button"
                          onClick={() => void generate("card", p.id)}
                          disabled={!canGenerate}
                          className="btn btn-secondary btn-sm"
                        >
                          {busyKey === `${p.id}-card` ? (
                            <SpinnerIcon className="spin-slow" />
                          ) : (
                            <ImageIcon />
                          )}
                          {busyKey === `${p.id}-card`
                            ? "生成中…"
                            : card?.cardUrl
                              ? "重做卡片"
                              : "生成卡片"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void generate("meme", p.id)}
                        disabled={!canGenerate}
                        className="btn btn-secondary btn-sm"
                      >
                        {busyKey === `${p.id}-meme` ? (
                          <SpinnerIcon className="spin-slow" />
                        ) : (
                          <CameraIcon />
                        )}
                        {busyKey === `${p.id}-meme`
                          ? "生成中…"
                          : tab === "cards"
                            ? card?.memeUrl
                              ? "重做表情"
                              : "生成表情"
                            : card?.memeUrl
                              ? "重做表情包"
                              : "生成表情包"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "actions" && (
          <section className="flex flex-col gap-4">
            <div className="panel-header !mb-0">
              <div className="flex flex-col gap-1">
                <h2 className="section-title">动作小剧场</h2>
                <p className="section-subtitle">
                  基准图就绪后自动生成点头、卖萌、招手；其余可点按钮生成。
                </p>
              </div>
              <span className="badge badge-neutral">
                {videoCount} / {PET_ACTIONS.length}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {PET_ACTIONS.map((action) => {
                const state = pet.actions.find((a) => a.actionId === action.id);
                const pending = Boolean(state?.pendingTaskId);
                const canGenerate = Boolean(pet.baseImage) && !pending && !busy;
                return (
                  <div key={action.id} className="generation-card media-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <FilmIcon style={{ color: "var(--accent)" }} />
                        {action.name}
                      </span>
                      <span
                        className={`badge ${
                          state?.videoUrl
                            ? "badge-success"
                            : pending
                              ? "badge-warning"
                              : "badge-neutral"
                        }`}
                      >
                        {state?.videoUrl
                          ? "已完成"
                          : pending
                            ? "生成中"
                            : "未生成"}
                      </span>
                    </div>

                    {state?.videoUrl ? (
                      <div className="media-frame aspect-video">
                        <video
                          src={state.videoUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="h-full w-full"
                        />
                      </div>
                    ) : (
                      <div className="media-frame flex aspect-video flex-col items-center justify-center gap-2 p-3 text-center">
                        <span className="play-badge" style={{ position: "static", transform: "none" }}>
                          <FilmIcon />
                        </span>
                        <span className="text-xs text-muted">
                          {state?.error ?? (pending ? "视频生成中，稍后自动刷新…" : "尚未生成")}
                        </span>
                        {pending && <span className="skeleton h-1 w-24 rounded-full" />}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void startAction(action.id)}
                      disabled={!canGenerate}
                      className="btn btn-secondary btn-sm w-fit"
                    >
                      {busyKey === `action-${action.id}` ? (
                        <SpinnerIcon className="spin-slow" />
                      ) : (
                        <PawIcon />
                      )}
                      {busyKey === `action-${action.id}`
                        ? "提交中…"
                        : pending
                          ? "生成中…"
                          : state?.videoUrl
                            ? "重做"
                            : "生成"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
