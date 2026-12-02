"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type SubmitEvent,
} from "react";
import Link from "next/link";
import {
  VIDEO_POLL_INTERVAL_MS,
  VIDEO_POLL_TIMEOUT_MS,
} from "@/lib/video";
import { extractLastFrame } from "@/lib/video-frame";
import {
  deriveActiveVideoTasks,
  videoKey,
  type VideoTask,
} from "@/lib/video-tasks";
import { VideoDialog, type VideoSubmitRequest } from "@/app/video-dialog";
import { Lightbox } from "@/app/lightbox";
import { CompareSlider } from "@/components/compare-slider";
import {
  AREAS,
  ASPECT_RATIOS,
  CUSTOM_STYLE,
  DEFAULT_AREA,
  IMAGE_PROMPT_MAX_LENGTH,
  MODELS,
  MODEL_DESCRIPTIONS,
  N_MAX,
  N_MIN,
  REFERENCE_MAX_BYTES,
  REFERENCE_MAX_COUNT,
  STYLE_MAX_LENGTH,
  STYLE_PRESETS,
  STYLE_SAMPLE_IMAGES,
  composePrompt,
  type Area,
  type AspectRatio,
  type Model,
} from "@/lib/minimax";
import {
  DEFAULT_IMAGE_PREFS,
  DRAFT_KEY,
  IMAGE_PREFS_KEY,
  parseImagePrefs,
  parsePromptDraft,
  storageGet,
  storageSet,
  type ImageFormPrefs,
} from "@/lib/prefs";
import {
  RECIPE_NAME_MAX_LENGTH,
  addRecipe,
  loadRecipes,
  makeRecipe,
  removeRecipe,
  saveRecipes,
  type Recipe,
} from "@/lib/recipe";
import type { GeneratedImage, HistoryEntry } from "@/lib/storage";
import type { UsageDay } from "@/lib/usage";
import { PROMPT_TEMPLATES, recentPrompts } from "@/lib/prompt-templates";
import {
  appendReferenceImage,
  collectReferenceImages,
  filterHistory,
  resolveLastRequest,
  waitingStage,
} from "@/lib/studio-view";
import {
  MAX_IMAGES_PER_DAY,
  MAX_VIDEOS_PER_DAY,
} from "@/lib/usage-limits";
import {
  ArrowRightIcon,
  CloseIcon,
  CompareIcon,
  DownloadIcon,
  ImageIcon,
  PawIcon,
  RefreshIcon,
  SparkIcon,
  StarIcon,
  TrashIcon,
  VideoIcon,
  WandIcon,
} from "@/components/icons";
import { ExportDataButton } from "@/components/export-data-button";
import { UsageResetTimer } from "@/components/usage-reset-timer";

const ELAPSED_TICK_MS = 1000;
const DRAFT_SAVE_DEBOUNCE_MS = 500;
const ERROR_DISMISS_MS = 8000;
const N_OPTIONS = Array.from({ length: N_MAX - N_MIN + 1 }, (_, i) => i + N_MIN);
// 历史区首屏批次数，点「加载更多」逐页追加
const HISTORY_PAGE_SIZE = 10;

type DialogTarget =
  | {
      mode: "image";
      historyId: string;
      imageIndex: number;
      imageFile: string;
      prompt: string;
    }
  | {
      mode: "continuation";
      sourceHistoryId: string;
      frameImage: string;
      /** 服务端建记录前新条目尚不存在，任务暂挂此键，建记录后迁移 */
      taskKey: string;
    };

interface GenerateRequest {
  prompt: string;
  model: Model;
  aspectRatio: AspectRatio;
  area: Area;
  n: number;
  style: string;
  images?: string[];
  disablePromptEnhanced?: boolean;
}

export default function StudioPage() {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<Model>(DEFAULT_IMAGE_PREFS.model);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    DEFAULT_IMAGE_PREFS.aspectRatio,
  );
  const [area, setArea] = useState<Area>(DEFAULT_IMAGE_PREFS.area);
  const [n, setN] = useState(DEFAULT_IMAGE_PREFS.n);
  const [styleChoice, setStyleChoice] = useState(DEFAULT_IMAGE_PREFS.styleChoice);
  const [customStyle, setCustomStyle] = useState(DEFAULT_IMAGE_PREFS.customStyle);
  // 偏好回读放在 mount 后而非 useState 初值：避免 SSR 首帧与服务端 HTML 不一致
  const [prefsReady, setPrefsReady] = useState(false);
  const [refImages, setRefImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [enhanceLoading, setEnhanceLoading] = useState(false);
  // 增强前原文，非 null 时展示「撤销增强」；任何手动/模板改写均清除
  const [preEnhancePrompt, setPreEnhancePrompt] = useState<string | null>(null);
  // 当前 prompt 是增强结果时非空：提交走两步生成（不再注入风格、关闭内置增强）
  const [enhancedPrompt, setEnhancedPrompt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<GeneratedImage[]>([]);
  const [failedCount, setFailedCount] = useState(0);
  const [lastRequest, setLastRequest] = useState<GenerateRequest | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [lastHistoryId, setLastHistoryId] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<DialogTarget | null>(null);
  const [extractingVideo, setExtractingVideo] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: GeneratedImage[];
    index: number;
    historyId: string | null;
  } | null>(null);
  const [historyVisible, setHistoryVisible] = useState(HISTORY_PAGE_SIZE);
  const [historyQuery, setHistoryQuery] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [videoTasks, setVideoTasks] = useState<Record<string, VideoTask>>({});
  const [usage, setUsage] = useState<UsageDay | null>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeNameDraft, setRecipeNameDraft] = useState("");
  const [compare, setCompare] = useState<{ before: string; after: string } | null>(
    null,
  );

  const refreshUsage = useCallback(() => {
    fetch("/api/usage")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setUsage(data);
        }
      })
      .catch(() => {
        // 用量加载失败不影响主流程，静默处理
      });
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/history");
      const data = await res.json();
      if (res.ok) {
        setHistory(data.history);
      }
    } catch {
      // 历史加载失败不影响主流程，静默处理
    }
  }, []);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.history) {
          setHistory(data.history);
        }
      })
      .catch(() => {
        // 历史加载失败不影响主流程，静默处理
      });
    void refreshUsage();
  }, [refreshUsage]);

  useEffect(() => {
    let cancelled = false;
    // 微任务延后应用：此时 hydration 已完成，读客户端 localStorage 不会引起 SSR 不一致
    void Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }
      const prefs = parseImagePrefs(storageGet(IMAGE_PREFS_KEY));
      setModel(prefs.model);
      setAspectRatio(prefs.aspectRatio);
      setArea(prefs.area);
      setN(prefs.n);
      setStyleChoice(prefs.styleChoice);
      setCustomStyle(prefs.customStyle);
      setPrompt(parsePromptDraft(storageGet(DRAFT_KEY)));
      setRecipes(loadRecipes());
      setPrefsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!prefsReady) {
      return;
    }
    storageSet(
      IMAGE_PREFS_KEY,
      JSON.stringify({ model, aspectRatio, area, n, styleChoice, customStyle }),
    );
  }, [prefsReady, model, aspectRatio, area, n, styleChoice, customStyle]);

  useEffect(() => {
    if (!prefsReady) {
      return;
    }
    const timer = setTimeout(
      () => storageSet(DRAFT_KEY, prompt),
      DRAFT_SAVE_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [prefsReady, prompt]);

  function updatePrompt(value: string) {
    setPrompt(value);
    setPreEnhancePrompt(null);
    setEnhancedPrompt(null);
  }

  function currentPrefs(): ImageFormPrefs {
    return { model, aspectRatio, area, n, styleChoice, customStyle };
  }

  function handleSaveRecipe() {
    const recipe = makeRecipe(
      crypto.randomUUID(),
      recipeNameDraft,
      prompt,
      currentPrefs(),
    );
    if (!recipe) {
      setError("请先填写配方名称");
      return;
    }
    const next = addRecipe(recipes, recipe);
    setRecipes(next);
    saveRecipes(next);
    setRecipeNameDraft("");
    setError(null);
  }

  function handleApplyRecipe(recipe: Recipe) {
    updatePrompt(recipe.prompt);
    setModel(recipe.prefs.model);
    setAspectRatio(recipe.prefs.aspectRatio);
    setArea(recipe.prefs.area);
    setN(recipe.prefs.n);
    setStyleChoice(recipe.prefs.styleChoice);
    setCustomStyle(recipe.prefs.customStyle);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleDeleteRecipe(id: string) {
    const next = removeRecipe(recipes, id);
    setRecipes(next);
    saveRecipes(next);
  }

  function lightboxReference(): string | undefined {
    const entry = lightbox?.historyId
      ? history.find((e) => e.id === lightbox.historyId)
      : undefined;
    return (entry ? collectReferenceImages(entry)[0] : undefined) ?? refImages[0];
  }

  useEffect(() => {
    if (!compare) {
      return;
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCompare(null);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [compare]);

  useEffect(() => {
    if (!loading) {
      return;
    }
    const timer = setInterval(
      () => setElapsedSec((s) => s + 1),
      ELAPSED_TICK_MS,
    );
    return () => clearInterval(timer);
  }, [loading]);

  // 顶部错误为瞬时提示，自动淡出；常驻会误导「仍在出错」
  useEffect(() => {
    if (!error) {
      return;
    }
    const timer = setTimeout(() => setError(null), ERROR_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [error]);

  // 生成结束（有结果）时自动定位到结果区：表单较长，结果常落在首屏之外
  useEffect(() => {
    if (!loading && images.length > 0) {
      resultsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [loading, images]);

  function readReferenceFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("读取参考图失败，请重试"));
      reader.readAsDataURL(file);
    });
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const files = Array.from(e.target.files ?? []);
    // 清空 input，允许移除后再次选择同一文件
    e.target.value = "";
    if (files.length === 0) {
      return;
    }
    const accepted: string[] = [];
    for (const file of files) {
      if (
        file.type !== "image/jpeg" &&
        file.type !== "image/png" &&
        file.type !== "image/webp"
      ) {
        setError("参考图仅支持 JPG / PNG / WebP 格式");
        continue;
      }
      if (file.size > REFERENCE_MAX_BYTES) {
        setError("参考图不能超过 10MB");
        continue;
      }
      try {
        accepted.push(await readReferenceFile(file));
      } catch (err) {
        setError(err instanceof Error ? err.message : "读取参考图失败，请重试");
      }
    }
    if (accepted.length === 0) {
      return;
    }
    let next = refImages;
    for (const url of accepted) {
      next = appendReferenceImage(next, url, REFERENCE_MAX_COUNT);
    }
    if (next.length === refImages.length) {
      setError(`参考图最多 ${REFERENCE_MAX_COUNT} 张，重复的会被忽略`);
      return;
    }
    setRefImages(next);
  }

  async function runGeneration(request: GenerateRequest, keepRequest = false) {
    setError(null);
    setLoading(true);
    setElapsedSec(0);
    setImages([]);
    setFailedCount(0);
    // 重试失败张数不能覆盖原请求，否则「再创作一批」会沿用失败数作为数量
    setLastRequest((prev) => resolveLastRequest(prev, request, keepRequest));
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `请求失败 (HTTP ${res.status})`);
      } else {
        setImages(data.images);
        setFailedCount(data.failedCount ?? 0);
        setLastHistoryId(data.historyId ?? null);
        // 成功即视为草稿已消费；失败分支不清，用户可改后重试
        storageSet(DRAFT_KEY, "");
        void refreshHistory();
        void refreshUsage();
      }
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (prompt.trim() === "") {
      setError("请输入图片描述");
      return;
    }
    // 增强结果已含风格描述且与当前文本一致时，走两步生成：不再注入风格、关闭内置增强
    const isEnhanced = enhancedPrompt !== null && prompt === enhancedPrompt;
    void runGeneration({
      prompt,
      model,
      aspectRatio,
      area,
      n,
      style: isEnhanced
        ? ""
        : styleChoice === CUSTOM_STYLE
          ? customStyle.trim()
          : styleChoice,
      ...(isEnhanced ? { disablePromptEnhanced: true } : {}),
      ...(refImages.length > 0 ? { images: refImages } : {}),
    });
  }

  function handleRegenerate() {
    if (lastRequest) {
      void runGeneration(lastRequest);
    }
  }

  async function handleEnhance() {
    setError(null);
    setEnhanceLoading(true);
    try {
      const effectiveStyle =
        styleChoice === CUSTOM_STYLE ? customStyle.trim() : styleChoice;
      const res = await fetch("/api/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // 连风格一起送增强，增强结果里自然保留风格意图
          prompt: composePrompt(prompt, effectiveStyle),
          aspectRatio,
          ...(refImages.length > 0 ? { images: refImages } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `请求失败 (HTTP ${res.status})`);
      } else {
        setPreEnhancePrompt(prompt);
        setEnhancedPrompt(data.prompt);
        setPrompt(data.prompt);
        void refreshUsage();
      }
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setEnhanceLoading(false);
    }
  }

  function handleUseAsReference(imageUrl: string) {
    setError(null);
    const next = appendReferenceImage(refImages, imageUrl, REFERENCE_MAX_COUNT);
    if (next.length === refImages.length) {
      setError(
        refImages.includes(imageUrl)
          ? "该图片已在参考图中"
          : `参考图最多 ${REFERENCE_MAX_COUNT} 张`,
      );
      return;
    }
    setRefImages(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleLoadEntry(entry: HistoryEntry) {
    setError(null);
    updatePrompt(entry.prompt);
    // 旧记录可能存着已下线的模型名，载入时回退到当前默认
    setModel(
      (MODELS as readonly string[]).includes(entry.model)
        ? entry.model
        : DEFAULT_IMAGE_PREFS.model,
    );
    setAspectRatio(entry.aspectRatio);
    setArea(entry.area ?? DEFAULT_AREA);
    setN(entry.n);
    // 旧记录只有单图字段，也要清掉当前残留，避免「以为带了参考图」
    setRefImages(collectReferenceImages(entry));
    if (entry.style && (STYLE_PRESETS as readonly string[]).includes(entry.style)) {
      setStyleChoice(entry.style);
    } else if (entry.style) {
      setStyleChoice(CUSTOM_STYLE);
      setCustomStyle(entry.style);
    } else {
      setStyleChoice("");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleDeleteEntry(entry: HistoryEntry) {
    if (!window.confirm("删除这批生成记录及其文件？不可恢复。")) {
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/history/${entry.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `删除失败 (HTTP ${res.status})`);
        return;
      }
      const prefix = `${entry.id}:`;
      setVideoTasks((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (key.startsWith(prefix)) {
            delete next[key];
          }
        }
        return next;
      });
      // 删掉的正是当前批次：撤下结果区，保持记录与展示一致
      if (entry.id === lastHistoryId) {
        setLastHistoryId(null);
        setImages([]);
        setFailedCount(0);
        setDialogTarget(null);
      }
      void refreshHistory();
    } catch {
      setError("网络错误，请稍后重试");
    }
  }

  async function handleTogglePin(entry: HistoryEntry) {
    const nextPinned = !entry.pinned;
    setError(null);
    // 乐观更新，失败时以服务端为准回滚
    setHistory((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, pinned: nextPinned } : e)),
    );
    try {
      const res = await fetch(`/api/history/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: nextPinned }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? `更新收藏失败 (HTTP ${res.status})`);
        void refreshHistory();
      }
    } catch {
      setError("网络错误，请稍后重试");
      void refreshHistory();
    }
  }

  function updateVideoTask(key: string, patch: VideoTask) {
    setVideoTasks((prev) => ({ ...prev, [key]: patch }));
  }

  function removeVideoTask(key: string) {
    setVideoTasks((prev) => {
      if (!(key in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  // 历史里的 pendingVideo ∪ 本机交互状态；重生成时即使已有旧视频也要恢复轮询
  const activeVideoTasks = useMemo(
    () => deriveActiveVideoTasks(history, videoTasks),
    [history, videoTasks],
  );

  function openVideoDialog(historyId: string, imageIndex: number) {
    const entry = history.find((e) => e.id === historyId);
    const img = entry?.images[imageIndex];
    if (!entry || !img) {
      setError("该图片尚未入库，无法生成视频");
      return;
    }
    const task = activeVideoTasks[videoKey(historyId, imageIndex)];
    if (task?.phase === "submitting" || task?.phase === "generating") {
      setError("该图片的视频仍在生成中，请稍候");
      return;
    }
    setError(null);
    setDialogTarget({
      mode: "image",
      historyId,
      imageIndex,
      imageFile: img.localUrl,
      prompt: entry.prompt,
    });
  }

  function submitVideoTask(
    historyId: string,
    imageIndex: number,
    req: VideoSubmitRequest,
    imageFile: string,
  ) {
    const key = videoKey(historyId, imageIndex);
    updateVideoTask(key, { phase: "submitting", historyId, imageIndex, req });
    void (async () => {
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageFile, historyId, imageIndex, ...req }),
        });
        const data = await res.json();
        if (!res.ok) {
          updateVideoTask(key, {
            phase: "error",
            historyId,
            imageIndex,
            req,
            error: data.error ?? `请求失败 (HTTP ${res.status})`,
          });
        } else {
          updateVideoTask(key, {
            phase: "generating",
            historyId,
            imageIndex,
            req,
            taskId: data.taskId,
            startedAt: Date.now(),
          });
          setDialogTarget(null);
        }
      } catch {
        updateVideoTask(key, {
          phase: "error",
          historyId,
          imageIndex,
          req,
          error: "网络错误，请稍后重试",
        });
      }
    })();
  }

  async function handleContinueVideo(sourceHistoryId: string, videoUrl: string) {
    if (extractingVideo) {
      return;
    }
    setError(null);
    setExtractingVideo(videoUrl);
    try {
      const frameImage = await extractLastFrame(videoUrl);
      setDialogTarget({
        mode: "continuation",
        sourceHistoryId,
        frameImage,
        taskKey: crypto.randomUUID(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "截取视频尾帧失败，请重试");
    } finally {
      setExtractingVideo(null);
    }
  }

  // 续生：服务端截取用的尾帧落盘并新建历史记录，任务键从临时键迁移到「新条目:0」，
  // 之后刷新恢复、失败重试均走普通图生视频链路
  function submitContinuation(
    target: Extract<DialogTarget, { mode: "continuation" }>,
    req: VideoSubmitRequest,
  ) {
    updateVideoTask(target.taskKey, {
      phase: "submitting",
      historyId: target.taskKey,
      imageIndex: 0,
      req,
    });
    void (async () => {
      try {
        const res = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...req,
            continuation: {
              frameImage: target.frameImage,
              sourceHistoryId: target.sourceHistoryId,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          updateVideoTask(target.taskKey, {
            phase: "error",
            historyId: target.taskKey,
            imageIndex: 0,
            req,
            error: data.error ?? `请求失败 (HTTP ${res.status})`,
          });
          return;
        }
        removeVideoTask(target.taskKey);
        updateVideoTask(videoKey(data.historyId, data.imageIndex), {
          phase: "generating",
          historyId: data.historyId,
          imageIndex: data.imageIndex,
          req,
          taskId: data.taskId,
          startedAt: Date.now(),
        });
        setDialogTarget(null);
        void refreshHistory();
      } catch {
        updateVideoTask(target.taskKey, {
          phase: "error",
          historyId: target.taskKey,
          imageIndex: 0,
          req,
          error: "网络错误，请稍后重试",
        });
      }
    })();
  }

  function handleVideoSubmit(req: VideoSubmitRequest) {
    if (!dialogTarget) {
      return;
    }
    if (dialogTarget.mode === "continuation") {
      submitContinuation(dialogTarget, req);
      return;
    }
    submitVideoTask(
      dialogTarget.historyId,
      dialogTarget.imageIndex,
      req,
      dialogTarget.imageFile,
    );
  }

  const resultsRef = useRef<HTMLDivElement>(null);
  const inflightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const generating = Object.values(activeVideoTasks).some((t) => t.phase === "generating");
    if (!generating) {
      return;
    }
    const timer = setInterval(() => {
      void (async () => {
        for (const [key, task] of Object.entries(activeVideoTasks)) {
          if (task.phase !== "generating" || !task.taskId) {
            continue;
          }
          if (inflightRef.current.has(key)) {
            continue;
          }
          if (task.startedAt && Date.now() - task.startedAt > VIDEO_POLL_TIMEOUT_MS) {
            updateVideoTask(key, { ...task, phase: "error", error: "视频生成超时，请重试" });
            continue;
          }
          inflightRef.current.add(key);
          try {
            const params = new URLSearchParams({
              taskId: task.taskId,
              historyId: task.historyId,
              imageIndex: String(task.imageIndex),
            });
            const res = await fetch(`/api/video?${params}`);
            const data = await res.json();
            if (!res.ok) {
              updateVideoTask(key, {
                ...task,
                phase: "error",
                error: data.error ?? `查询失败 (HTTP ${res.status})`,
              });
            } else if (data.status === "Success") {
              updateVideoTask(key, { ...task, phase: "done", videoUrl: data.videoUrl });
              void refreshHistory();
              void refreshUsage();
            } else if (data.status === "Fail") {
              updateVideoTask(key, {
                ...task,
                phase: "error",
                error: data.error ?? "视频生成失败",
              });
            }
          } catch {
            // 单次轮询网络异常忽略，由超时窗口兜底
          } finally {
            inflightRef.current.delete(key);
          }
        }
      })();
    }, VIDEO_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeVideoTasks, refreshHistory, refreshUsage]);

  const recent = recentPrompts(history);
  // 收藏排最前；稳定排序，仅影响展示，recentPrompts / 视频任务派生仍吃原始时间倒序
  const displayHistory = useMemo(
    () =>
      [...history].sort(
        (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)),
      ),
    [history],
  );
  const visibleHistory = useMemo(
    () => filterHistory(displayHistory, { query: historyQuery, pinnedOnly }),
    [displayHistory, historyQuery, pinnedOnly],
  );
  const skeletonRatio = aspectRatio.replace(":", " / ");
  const dialogTask = dialogTarget
    ? activeVideoTasks[
        dialogTarget.mode === "continuation"
          ? dialogTarget.taskKey
          : videoKey(dialogTarget.historyId, dialogTarget.imageIndex)
      ]
    : undefined;
  // 同批次其他图片可选作尾帧；结果区批次生成后即入历史，故统一从 history 取
  const dialogOtherImages = useMemo(() => {
    if (!dialogTarget || dialogTarget.mode === "continuation") {
      return [];
    }
    const entry = history.find((e) => e.id === dialogTarget.historyId);
    if (!entry) {
      return [];
    }
    return entry.images
      .filter((_, i) => i !== dialogTarget.imageIndex)
      .map((img) => img.localUrl);
  }, [history, dialogTarget]);

  return (
    <main className="page-shell flex flex-col gap-8">
      <section className="fade-up flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <span className="eyebrow">AI Creation Studio</span>
          <h1 className="hero-title">
            想象力，<span className="gradient-text">一键成像</span>
          </h1>
          <p className="hero-subtitle">
            文生图 · 图生图 · 图生视频 · 视频续生，基于 MiniMax H3 与 Hailuo。
          </p>
        </div>
        <Link href="/pets" className="btn btn-secondary w-fit">
          <PawIcon /> 宠物 AI 分身 <ArrowRightIcon />
        </Link>
      </section>

      <form onSubmit={handleSubmit} className="panel panel-pad flex flex-col gap-5 fade-up">
        <textarea
          value={prompt}
          onChange={(e) => updatePrompt(e.target.value)}
          maxLength={IMAGE_PROMPT_MAX_LENGTH}
          rows={4}
          placeholder="描述你想生成的图片，例如：一只戴帽子的猫走在东京街头，赛博朋克风格"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="field text-base sm:text-sm"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="char-count">
            {prompt.length}/{IMAGE_PROMPT_MAX_LENGTH} · Ctrl/⌘+Enter 生成
          </span>
          <div className="flex gap-2">
          {preEnhancePrompt !== null && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setPrompt(preEnhancePrompt);
                setPreEnhancePrompt(null);
                setEnhancedPrompt(null);
              }}
              className="btn btn-secondary btn-sm"
            >
              撤销增强
            </button>
          )}
          <button
            type="button"
            disabled={!prompt.trim() || loading || enhanceLoading}
            onClick={() => void handleEnhance()}
            className="btn btn-secondary btn-sm"
          >
            {enhanceLoading ? (
              <span className="spin-slow inline-flex"><WandIcon /></span>
            ) : (
              <WandIcon />
            )}
            {enhanceLoading ? "增强中…" : "H3 增强"}
          </button>
          </div>
        </div>

        {enhancedPrompt !== null && (
          <span className="badge badge-success w-fit">
            已增强 · 生成时不再重复计费
          </span>
        )}

        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted">灵感示例</span>
            {PROMPT_TEMPLATES.map((t) => (
              <button
                key={t.label}
                type="button"
                disabled={loading}
                onClick={() => updatePrompt(t.prompt)}
                className="chip"
              >
                {t.label}
              </button>
            ))}
          </div>
          {recent.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted">最近写过</span>
              {recent.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={loading}
                  title={p}
                  onClick={() => updatePrompt(p)}
                  className="chip max-w-56 truncate"
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-muted/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted">我的配方</span>
            <input
              value={recipeNameDraft}
              onChange={(e) => setRecipeNameDraft(e.target.value)}
              maxLength={RECIPE_NAME_MAX_LENGTH}
              placeholder="给当前描述与参数起个名字"
              aria-label="配方名称"
              className="field !w-auto flex-1 !py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={handleSaveRecipe}
              className="btn btn-secondary btn-sm"
            >
              保存配方
            </button>
          </div>
          {recipes.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {recipes.map((r) => (
                <span key={r.id} className="chip gap-1.5">
                  <button
                    type="button"
                    disabled={loading}
                    title={r.prompt}
                    onClick={() => handleApplyRecipe(r)}
                    className="max-w-40 truncate"
                  >
                    {r.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`删除配方 ${r.name}`}
                    onClick={() => handleDeleteRecipe(r.id)}
                    className="text-muted hover:text-danger"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-faint">保存常用描述与参数组合，下次一键套用。</p>
          )}
        </div>

        <div className="field-row">
          <label className="flex flex-col gap-2 text-sm text-soft">
            模型
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as Model)}
              className="field"
            >
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {m} · {MODEL_DESCRIPTIONS[m]}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2 text-sm text-soft">
            宽高比
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              className="field"
            >
              {ASPECT_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2 text-sm text-soft">
            尺寸档位
            <select
              value={area}
              onChange={(e) => setArea(e.target.value as Area)}
              className="field"
            >
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-2 text-sm text-soft">
            <span>数量</span>
            <div role="radiogroup" aria-label="数量" className="flex flex-wrap gap-1.5">
              {N_OPTIONS.map((v) => {
                const selected = n === v;
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setN(v)}
                    className={`chip min-w-8 justify-center ${selected ? "chip-active font-semibold" : ""}`}
                  >
                    {v}
                  </button>
                );
              })}
            </div>
          </div>

        </div>

        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium text-soft">画面风格</span>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {STYLE_PRESETS.map((s, i) => {
              const selected = styleChoice === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyleChoice(selected ? "" : s)}
                  aria-pressed={selected}
                  className={`group flex flex-col gap-1.5 rounded-xl border p-1.5 transition-all ${
                    selected
                      ? "border-accent bg-accent-soft shadow-sm"
                      : "border-transparent hover:border-line hover:bg-surface-muted"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={STYLE_SAMPLE_IMAGES[i]}
                    alt={`${s}风格示例`}
                    loading="lazy"
                    className="aspect-square w-full rounded-lg object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                  <span
                    className={`truncate text-center text-xs ${
                      selected ? "font-semibold text-accent" : "text-muted"
                    }`}
                  >
                    {s}
                  </span>
                </button>
              );
            })}
            {(
              [
                { value: "", label: "无" },
                { value: CUSTOM_STYLE, label: CUSTOM_STYLE },
              ] as const
            ).map((chip) => {
              const selected = styleChoice === chip.value;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() =>
                    setStyleChoice(selected ? "" : chip.value)
                  }
                  aria-pressed={selected}
                  className={`flex flex-col gap-1.5 rounded-xl border p-1.5 transition-all ${
                    selected
                      ? "border-accent bg-accent-soft shadow-sm"
                      : "border-transparent hover:border-line hover:bg-surface-muted"
                  }`}
                >
                  <span
                    className={`flex aspect-square w-full items-center justify-center rounded-lg border border-dashed text-sm ${
                      selected
                        ? "border-accent text-accent"
                        : "border-line text-faint"
                    }`}
                  >
                    {chip.label === CUSTOM_STYLE ? "✎" : "—"}
                  </span>
                  <span
                    className={`truncate text-center text-xs ${
                      selected ? "font-semibold text-accent" : "text-muted"
                    }`}
                  >
                    {chip.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {styleChoice === CUSTOM_STYLE && (
          <input
            type="text"
            value={customStyle}
            maxLength={STYLE_MAX_LENGTH}
            onChange={(e) => setCustomStyle(e.target.value)}
            placeholder="输入自定义风格，例如：复古胶片、水彩插画、3D 皮克斯"
            className="field"
          />
        )}

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-soft">
              参考图（可选，最多 {REFERENCE_MAX_COUNT} 张，上传后即为图生图）
            </span>
            {refImages.length > 0 && (
              <button
                type="button"
                onClick={() => setRefImages([])}
                className="btn btn-ghost btn-sm"
              >
                清空参考图
              </button>
            )}
          </div>
          <label className="dropzone !py-5">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => void handleFileSelect(e)}
              className="hidden"
            />
            <span className="dropzone-icon">
              <ImageIcon style={{ fontSize: "1.3rem" }} />
            </span>
            <span className="text-sm font-medium">上传参考图（可多选）</span>
            <span className="text-xs text-muted">
              JPG / PNG / WebP · 每张小于 10MB · 多图分别锚定主体与风格
            </span>
          </label>
          {refImages.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {refImages.map((url, i) => (
                <div key={`${url.slice(-32)}-${i}`} className="relative">
                  <div className="media-frame aspect-square w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`参考图 ${i + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRefImages(refImages.filter((_, index) => index !== i))
                    }
                    aria-label={`移除参考图 ${i + 1}`}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-sm text-white hover:bg-black"
                  >
                    ×
                  </button>
                  <span className="badge badge-neutral absolute bottom-1 left-1">
                    {i + 1}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="divider" />

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary h-11 w-full sm:w-fit"
        >
          {loading ? (
            <span className="spin-slow inline-flex"><SparkIcon /></span>
          ) : (
            <SparkIcon />
          )}
          {loading ? "生成中，请稍候…" : "生成图片"}
          {!loading && <ArrowRightIcon />}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4"
        >
          <div className="toast toast-error pointer-events-auto max-w-xl fade-up">
            <span className="min-w-0 flex-1 break-words">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="关闭提示"
              className="btn btn-ghost btn-sm shrink-0"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {loading && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {Array.from({ length: n }, (_, i) => (
              <div
                key={i}
                style={{ aspectRatio: skeletonRatio }}
                className="media-frame skeleton"
              >
                <div className="relative z-10 flex h-full items-center justify-center gap-2 text-sm text-muted">
                  <span className="spin-slow inline-flex text-accent"><SparkIcon /></span>
                  第 {i + 1} 张生成中…
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-1 text-center">
            <p className="text-xs text-muted" role="status">
              {waitingStage(elapsedSec) === "submitting"
                ? "正在提交生成请求…"
                : "MiniMax 正在生成，通常需要几分钟…"}
            </p>
            <p className="text-xs text-muted">
              已等待 <span className="font-semibold tabular-nums text-soft">{elapsedSec}s</span> · 可以离开页面，完成后自动定位到结果
            </p>
          </div>
        </div>
      )}

      {!loading && images.length > 0 && (
        <div ref={resultsRef} className="flex flex-col gap-4">
          <div className="panel-header !mb-0">
            <div className="flex flex-col gap-1">
              <h2 className="section-title">生成结果</h2>
              <p className="section-subtitle">
                {failedCount > 0
                  ? `成功生成 ${images.length} 张，${failedCount} 张失败`
                  : `已生成 ${images.length} 张`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {failedCount > 0 && lastRequest && (
                <button
                  type="button"
                  onClick={() =>
                    void runGeneration({ ...lastRequest, n: failedCount }, true)
                  }
                  className="btn btn-secondary btn-sm"
                >
                  重试失败的 {failedCount} 张
                </button>
              )}
              <button
                type="button"
                onClick={handleRegenerate}
                className="btn btn-secondary btn-sm"
              >
                <RefreshIcon /> 再创作一批
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {images.map((img, i) => {
              const task = lastHistoryId
                ? activeVideoTasks[videoKey(lastHistoryId, i)]
                : undefined;
              const videoReq = task?.phase === "error" ? task.req : undefined;
              return (
              <figure key={`${img.localUrl}-${i}`} className="generation-card fade-up">
                <button
                  type="button"
                  onClick={() =>
                    setLightbox({ images, index: i, historyId: lastHistoryId })
                  }
                  aria-label={`放大预览第 ${i + 1} 张图片`}
                  className="media-frame media-zoom block w-full cursor-zoom-in"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.localUrl} alt={`生成图片 ${i + 1}`} className="w-full" />
                </button>
                <figcaption className="flex flex-col gap-2 text-sm">
                  <div className="card-actions text-xs">
                    <a
                      href={img.localUrl}
                      download={img.localUrl.split("/").pop()}
                      className="icon-link"
                    >
                      <DownloadIcon /> 下载
                    </a>
                    <button
                      type="button"
                      onClick={() => handleUseAsReference(img.localUrl)}
                      className="icon-link"
                    >
                      <ImageIcon /> 作为参考图
                    </button>
                    {refImages.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCompare({
                            before: refImages[0],
                            after: img.localUrl,
                          })
                        }
                        className="icon-link"
                      >
                        <CompareIcon /> 对比参考图
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        task?.phase === "submitting" ||
                        task?.phase === "generating"
                      }
                      onClick={() => {
                        if (!lastHistoryId) {
                          setError("该图片尚未入库，无法生成视频");
                          return;
                        }
                        setError(null);
                        setDialogTarget({
                          mode: "image",
                          historyId: lastHistoryId,
                          imageIndex: i,
                          imageFile: img.localUrl,
                          prompt: lastRequest?.prompt ?? prompt,
                        });
                      }}
                      className="icon-link disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <VideoIcon /> 生成视频
                    </button>
                  </div>
                  {task?.phase === "submitting" && (
                    <span className="badge badge-neutral w-fit">提交中…</span>
                  )}
                  {task?.phase === "generating" && (
                    <span className="badge badge-warning w-fit">视频生成中，约需几分钟…</span>
                  )}
                  {task?.phase === "error" && (
                    <span className="flex flex-wrap items-center gap-2 text-xs text-danger">
                      {task.error}
                      {videoReq && (
                        <button
                          type="button"
                          onClick={() =>
                            submitVideoTask(
                              task.historyId,
                              task.imageIndex,
                              videoReq,
                              img.localUrl,
                            )
                          }
                          className="icon-link !text-danger underline"
                        >
                          重试
                        </button>
                      )}
                    </span>
                  )}
                  {task?.phase === "done" && task.videoUrl && (
                    <div className="flex flex-col gap-2">
                      <div className="media-frame aspect-video">
                        <video
                          src={task.videoUrl}
                          controls
                          playsInline
                          className="h-full w-full"
                        />
                      </div>
                      <div className="card-actions text-xs">
                        <a
                          href={task.videoUrl}
                          download={task.videoUrl.split("/").pop()}
                          className="icon-link"
                        >
                          <DownloadIcon /> 下载视频
                        </a>
                        <button
                          type="button"
                          disabled={Boolean(extractingVideo) || !lastHistoryId}
                          onClick={() =>
                            lastHistoryId &&
                            void handleContinueVideo(lastHistoryId, task.videoUrl!)
                          }
                          className="icon-link disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <RefreshIcon />
                          {extractingVideo === task.videoUrl
                            ? "提取尾帧…"
                            : "继续生成"}
                        </button>
                      </div>
                    </div>
                  )}
                </figcaption>
              </figure>
              );
            })}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="panel-header !mb-0">
            <div className="flex flex-col gap-1">
              <h2 className="section-title">历史生成</h2>
              <p className="section-subtitle">收藏常用批次，或载入参数继续创作。</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ExportDataButton
                apiPath="/api/history"
                fileName="visual-gen-history.json"
                label="导出历史"
              />
              <span className="badge badge-neutral">{history.length} 批</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={historyQuery}
              onChange={(e) => {
                setHistoryQuery(e.target.value);
                setHistoryVisible(HISTORY_PAGE_SIZE);
              }}
              placeholder="搜索历史描述"
              aria-label="搜索历史描述"
              className="field max-w-xs"
            />
            <button
              type="button"
              onClick={() => {
                setPinnedOnly((v) => !v);
                setHistoryVisible(HISTORY_PAGE_SIZE);
              }}
              aria-pressed={pinnedOnly}
              className={`btn btn-sm ${pinnedOnly ? "btn-primary" : "btn-secondary"}`}
            >
              <StarIcon style={{ fontSize: "0.8rem" }} /> 仅看收藏
            </button>
            {(historyQuery !== "" || pinnedOnly) && (
              <button
                type="button"
                onClick={() => {
                  setHistoryQuery("");
                  setPinnedOnly(false);
                  setHistoryVisible(HISTORY_PAGE_SIZE);
                }}
                className="btn btn-ghost btn-sm"
              >
                清除筛选
              </button>
            )}
          </div>
          {visibleHistory.length === 0 && (
            <div className="empty-state">
              <span>没有匹配的历史记录，换个关键词试试。</span>
            </div>
          )}
          {visibleHistory.slice(0, historyVisible).map((entry) => (
            <div key={entry.id} className="panel panel-solid panel-pad flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:basis-auto">
                  <span className="line-clamp-2 text-sm text-soft">{entry.prompt}</span>
                  <span className="text-xs text-faint">
                    {new Date(entry.createdAt).toLocaleString()} · {entry.aspectRatio} ·{" "}
                    {entry.images.length} 张
                  </span>
                </div>
                <div className="flex flex-wrap shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(entry)}
                    title={entry.pinned ? "取消收藏" : "收藏置顶"}
                    className={`btn btn-sm ${entry.pinned ? "btn-primary" : "btn-secondary"}`}
                  >
                    <StarIcon style={{ fontSize: "0.8rem" }} />
                    {entry.pinned ? "已收藏" : "收藏"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadEntry(entry)}
                    className="btn btn-secondary btn-sm"
                  >
                    载入参数
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteEntry(entry)}
                    className="btn btn-danger btn-sm"
                    aria-label="删除这批记录"
                  >
                    <TrashIcon style={{ fontSize: "0.8rem" }} />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {entry.images.map((img, i) => {
                  const task = activeVideoTasks[videoKey(entry.id, i)];
                  const videoReq = task?.phase === "error" ? task.req : undefined;
                  const busy =
                    task?.phase === "submitting" || task?.phase === "generating";
                  return (
                  <div key={`${entry.id}-${img.localUrl}-${i}`} className="flex gap-2">
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            images: entry.images,
                            index: i,
                            historyId: entry.id,
                          })
                        }
                        title="点击放大"
                        className="media-frame media-zoom h-20 w-20"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img.localUrl} alt={`历史图片 ${i + 1}`} />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setError(null);
                          setDialogTarget({
                            mode: "image",
                            historyId: entry.id,
                            imageIndex: i,
                            imageFile: img.localUrl,
                            prompt: entry.prompt,
                          });
                        }}
                        className="icon-link justify-center text-xs sm:text-[0.7rem] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        生成视频
                      </button>
                    </div>
                    {img.videoUrl && (
                      <div className="flex flex-col gap-1">
                        <div className="media-frame h-20 w-20">
                          <video
                            src={img.videoUrl}
                            controls
                            preload="none"
                            title="生成的视频"
                            className="h-full w-full"
                          />
                        </div>
                        {busy && (
                          <span className="badge badge-warning w-fit text-[0.65rem]">
                            重新生成中
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={Boolean(extractingVideo)}
                          onClick={() =>
                            void handleContinueVideo(entry.id, img.videoUrl!)
                          }
                          className="icon-link justify-center text-xs sm:text-[0.7rem] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {extractingVideo === img.videoUrl
                            ? "提取尾帧…"
                            : "继续生成"}
                        </button>
                      </div>
                    )}
                    {!img.videoUrl && (busy || img.pendingVideo) && (
                      <span className="media-frame skeleton flex h-20 w-20 items-center justify-center p-1 text-center text-xs sm:text-[0.7rem] text-muted">
                        <span className="relative z-10">
                          {task?.phase === "submitting" ? "提交中…" : "视频生成中…"}
                        </span>
                      </span>
                    )}
                    {task?.phase === "error" && (
                      <div className="flex h-20 w-32 flex-col justify-center gap-1 text-xs text-danger">
                        <span className="line-clamp-2">{task.error}</span>
                        {videoReq && (
                          <button
                            type="button"
                            onClick={() =>
                              submitVideoTask(entry.id, i, videoReq, img.localUrl)
                            }
                            className="icon-link !text-danger self-start underline"
                          >
                            重试
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
          {visibleHistory.length > historyVisible && (
            <button
              type="button"
              onClick={() => setHistoryVisible((v) => v + HISTORY_PAGE_SIZE)}
              className="btn btn-secondary self-center"
            >
              加载更多（还有 {visibleHistory.length - historyVisible} 批）
            </button>
          )}
        </section>
      )}

      {usage && (
        <footer className="panel panel-pad flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted">
          <span className="font-medium text-soft">今日用量</span>
          <span>图片 {usage.images} / {MAX_IMAGES_PER_DAY}</span>
          <span>视频 {usage.videos} / {MAX_VIDEOS_PER_DAY}</span>
          <span>增强 {usage.polishes}</span>
          <UsageResetTimer />
        </footer>
      )}

      {lightbox && (
        <Lightbox
          images={lightbox.images}
          index={lightbox.index}
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onClose={() => setLightbox(null)}
          onUseAsReference={(url) => {
            handleUseAsReference(url);
            setLightbox(null);
          }}
          onGenerateVideo={
            lightbox.historyId
              ? (index) => {
                  openVideoDialog(lightbox.historyId!, index);
                  setLightbox(null);
                }
              : undefined
          }
          compareBefore={lightboxReference()}
          onCompare={() => {
            const before = lightboxReference();
            if (before) {
              setCompare({
                before,
                after: lightbox.images[lightbox.index].localUrl,
              });
            }
            setLightbox(null);
          }}
        />
      )}

      {compare && (
        <div
          className="modal-backdrop flex-col gap-4"
          onClick={() => setCompare(null)}
          role="dialog"
          aria-modal="true"
          aria-label="参考图对比"
        >
          <div
            className="w-full max-w-[92vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <CompareSlider before={compare.before} after={compare.after} />
          </div>
          <button
            type="button"
            onClick={() => setCompare(null)}
            className="btn btn-ghost btn-sm text-zinc-300"
          >
            <CloseIcon /> 关闭对比
          </button>
          <span className="text-[0.7rem] text-zinc-500">拖动滑块对比 · ESC 关闭</span>
        </div>
      )}

      {dialogTarget && (
        <VideoDialog
          initialPrompt={dialogTarget.mode === "continuation" ? "" : dialogTarget.prompt}
          submitting={dialogTask?.phase === "submitting"}
          error={dialogTask?.phase === "error" ? dialogTask.error ?? null : null}
          otherImages={dialogOtherImages}
          continuationFrame={
            dialogTarget.mode === "continuation" ? dialogTarget.frameImage : undefined
          }
          onClose={() => setDialogTarget(null)}
          onSubmit={handleVideoSubmit}
        />
      )}
    </main>
  );
}
