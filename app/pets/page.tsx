"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { isBlurry } from "@/lib/pet-clarity";
import { scoreDataUrl } from "@/lib/pet-clarity-browser";
import {
  GROUP_MAX_PETS,
  GROUP_MIN_PETS,
  GROUP_PROMPT_MAX_LENGTH,
  PET_NAME_MAX_LENGTH,
  PET_PHOTO_MAX,
  PET_PHOTO_MIN,
  type GroupMode,
  type Pet,
  type PetGroup,
} from "@/lib/pet-types";
import {
  ArrowRightIcon,
  BulbIcon,
  CameraIcon,
  CloseIcon,
  ExternalIcon,
  FilmIcon,
  ImageIcon,
  PawIcon,
  ShieldIcon,
  SparkIcon,
  SpinnerIcon,
  TrashIcon,
  UploadIcon,
} from "@/components/icons";
import { ExportDataButton } from "@/components/export-data-button";

interface Upload {
  name: string;
  dataUrl: string;
  score: number;
}

const STEPS = [
  {
    icon: CameraIcon,
    title: "上传照片",
    desc: `3—5 张清晰照片，正脸、全身与不同角度各一张。`,
  },
  {
    icon: SparkIcon,
    title: "生成基准形象",
    desc: "AI 融合你的照片，得到一张统一的 3D 卡通基准图。",
  },
  {
    icon: PawIcon,
    title: "玩转分身",
    desc: "一键生成职业卡、表情包与动作视频，还能分享给朋友。",
  },
];

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`读取 ${file.name} 失败`));
    reader.readAsDataURL(file);
  });
}

export default function PetsPage() {
  const router = useRouter();
  const [pets, setPets] = useState<Pet[]>([]);
  const [name, setName] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [groups, setGroups] = useState<PetGroup[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [groupMode, setGroupMode] = useState<GroupMode>("photo");
  const [groupPrompt, setGroupPrompt] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);

  const refreshGroups = useCallback(() => {
    fetch("/api/pets/groups")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("加载失败"))))
      .then((data: { groups: PetGroup[] }) => setGroups(data.groups))
      .catch(() => {
        // 合照列表加载失败不阻断主流程
      });
  }, []);

  const refresh = useCallback(() => {
    fetch("/api/pets")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("加载失败"))))
      .then((data: { pets: Pet[] }) => setPets(data.pets))
      .catch(() => {
        // 列表加载失败不阻断创建流程
      });
  }, []);

  useEffect(() => {
    refresh();
    refreshGroups();
  }, [refresh, refreshGroups]);

  async function processFiles(files: File[]) {
    setError("");
    if (files.length === 0) {
      return;
    }
    try {
      const next = await Promise.all(
        files.slice(0, PET_PHOTO_MAX).map(async (file) => {
          const dataUrl = await readAsDataUrl(file);
          return {
            name: file.name,
            dataUrl,
            score: await scoreDataUrl(dataUrl),
          };
        }),
      );
      setUploads(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "照片读取失败");
    }
  }

  function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    void processFiles(Array.from(e.target.files ?? []));
    // 允许重复选择同一文件
    e.target.value = "";
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void processFiles(Array.from(e.dataTransfer.files));
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (uploads.length < PET_PHOTO_MIN) {
      setError(`请至少上传 ${PET_PHOTO_MIN} 张照片`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/pets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          photos: uploads.map((u) => u.dataUrl),
          clarity: uploads.map((u) => u.score),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "创建宠物失败");
      }
      router.push(`/pets/${data.pet.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建宠物失败");
      setBusy(false);
    }
  }

  function toggleSelected(id: string) {
    setError("");
    if (selected.includes(id)) {
      setSelected(selected.filter((item) => item !== id));
      return;
    }
    if (selected.length >= GROUP_MAX_PETS) {
      setError(`最多选择 ${GROUP_MAX_PETS} 只宠物`);
      return;
    }
    setSelected([...selected, id]);
  }

  async function handleGenerateGroup() {
    if (selected.length < GROUP_MIN_PETS) {
      setError(`请至少选择 ${GROUP_MIN_PETS} 只宠物`);
      return;
    }
    setError("");
    setGroupBusy(true);
    try {
      const res = await fetch("/api/pets/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petIds: selected,
          mode: groupMode,
          prompt: groupPrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "生成合照失败");
      }
      setGroupPrompt("");
      refreshGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成合照失败");
    } finally {
      setGroupBusy(false);
    }
  }

  async function handleDeleteGroup(id: string) {
    if (!window.confirm("删除这张合照及其图片？不可恢复。")) {
      return;
    }
    setError("");
    try {
      const res = await fetch(`/api/pets/groups/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "删除失败");
      }
      refreshGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除合照失败");
    }
  }

  return (
    <main className="page-shell">
      <section className="fade-up flex flex-col gap-3">
        <span className="eyebrow">Pet Avatar Studio</span>
        <h1 className="hero-title">
          给你的毛孩子，<span className="gradient-text">一个 AI 分身</span>
        </h1>
        <p className="hero-subtitle">
          几张照片，生成专属基准形象；职业卡、表情包与动作视频一键搞定，还可以生成分享页和朋友一起玩。
        </p>
      </section>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <form onSubmit={handleCreate} className="panel panel-pad flex flex-col gap-5 fade-up">
          <div>
            <h2 className="section-title">创建新分身</h2>
            <p className="section-subtitle">先起个名字，再挑几张好看的照片。</p>
          </div>

          {error && (
            <div role="alert" className="toast toast-error fade-up">
              <ShieldIcon style={{ fontSize: "1.1rem", flexShrink: 0 }} />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          <div className="flex flex-col">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="pet-name" className="field-label">宠物名字</label>
              <span className="char-count">{name.length}/{PET_NAME_MAX_LENGTH}</span>
            </div>
            <input
              id="pet-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={PET_NAME_MAX_LENGTH}
              placeholder="例如：旺财"
              className="field"
            />
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="field-label !mb-0">上传照片</span>
              <span className="char-count">
                已选 {uploads.length} / {PET_PHOTO_MAX}
              </span>
            </div>

            <div
              className={`dropzone${dragging ? " dropzone-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragging(false);
                }
              }}
              onDrop={handleDrop}
            >
              <label htmlFor="pet-photos" className="flex cursor-pointer flex-col items-center gap-2">
                <input
                  id="pet-photos"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFiles}
                  className="hidden"
                />
                <span className="dropzone-icon">
                  <UploadIcon style={{ fontSize: "1.35rem" }} />
                </span>
                <span className="text-sm font-medium">
                  拖入照片，或<span className="text-accent">点击选择</span>
                </span>
                <span className="text-xs text-muted">
                  JPG / PNG / WebP · 单张 &lt; 10MB · 正脸、全身、不同角度
                </span>
              </label>
            </div>

            {uploads.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {uploads.map((upload, i) => {
                  const blurry = isBlurry(upload.score);
                  return (
                    <li key={`${upload.name}-${i}`} className="thumb-card fade-up">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={upload.dataUrl}
                        alt={upload.name}
                        className="aspect-square w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setUploads((prev) => prev.filter((_, index) => index !== i))
                        }
                        aria-label={`移除 ${upload.name}`}
                        className="thumb-remove"
                      >
                        <CloseIcon style={{ fontSize: "0.85rem" }} />
                      </button>
                      <div className="flex flex-col gap-1.5 p-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-muted">{upload.name}</span>
                          <span className={`badge ${blurry ? "badge-warning" : "badge-success"}`}>
                            {blurry ? "偏模糊" : "清晰"}
                          </span>
                        </div>
                        <div className="clarity-bar">
                          <div
                            className={`clarity-fill${blurry ? " clarity-fill-low" : ""}`}
                            style={{ width: `${Math.min(100, Math.round(upload.score))}%` }}
                          />
                        </div>
                        <span className="text-[0.6875rem] text-faint">
                          清晰度 {Math.round(upload.score)}
                          {blurry ? " · 建议重拍" : " · 合格"}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {uploads.length > 0 && uploads.length < PET_PHOTO_MIN && (
              <p className="badge badge-warning w-fit">
                还需要 {PET_PHOTO_MIN - uploads.length} 张
              </p>
            )}
          </div>

          <div className="divider" />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy || uploads.length < PET_PHOTO_MIN || !name.trim()}
              className="btn btn-primary"
            >
              {busy ? (
                <>
                  <span className="spin-slow inline-flex">
                    <SparkIcon />
                  </span>
                  创建中…
                </>
              ) : (
                <>
                  <PawIcon />
                  创建宠物分身
                  <ArrowRightIcon />
                </>
              )}
            </button>
            <span className="text-xs text-faint">创建后将进入工作台，可继续生成各种内容。</span>
          </div>
        </form>

        <aside className="flex flex-col gap-4">
          <div className="panel panel-pad">
            <h2 className="section-title">只需三步</h2>
            <ol className="mt-4 flex flex-col gap-4">
              {STEPS.map(({ icon: StepIcon, title, desc }, i) => (
                <li key={title} className="step-card">
                  <span className="step-number">{i + 1}</span>
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <StepIcon style={{ fontSize: "0.9rem", color: "var(--accent)" }} />
                      {title}
                    </span>
                    <span className="text-xs leading-relaxed text-muted">{desc}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="panel panel-pad">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <BulbIcon style={{ color: "var(--accent)" }} />
              拍摄小贴士
            </h3>
            <ul className="mt-3 flex flex-col gap-2 text-xs leading-relaxed text-muted">
              <li>· 光线充足、五官清晰，避免逆光与遮挡</li>
              <li>· 背景尽量干净，主体占画面大部分</li>
              <li>· 正脸、全身、侧面各一张，一致性更好</li>
              <li>· 系统会自动检测清晰度，偏模糊会提示重拍</li>
              <li>· 创建后会自动预生成 3 个动作视频，占用今日视频额度</li>
            </ul>
          </div>
        </aside>
      </div>

      <section className="mt-12 flex flex-col gap-4">
        <div className="panel-header !mb-0">
          <div className="flex flex-col gap-1">
            <h2 className="section-title">我的宠物</h2>
            <p className="section-subtitle">已创建的分身都在这里，点卡片继续创作。</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ExportDataButton
              apiPath="/api/pets"
              fileName="visual-gen-pets.json"
              label="导出宠物数据"
            />
            <span className="badge badge-neutral">{pets.length} 只</span>
          </div>
        </div>

        {pets.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">
              <PawIcon style={{ fontSize: "1.4rem" }} />
            </span>
            <span>还没有宠物，上传照片开始吧。</span>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {pets.map((pet) => (
              <li key={pet.id} className="generation-card">
                <div className="flex gap-4">
                  <div className="media-frame media-zoom h-24 w-24 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pet.baseImage ?? pet.photos[0]?.url}
                      alt={pet.name}
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelected(pet.id)}
                        aria-pressed={selected.includes(pet.id)}
                        className={`chip ${selected.includes(pet.id) ? "!border-accent !text-accent" : ""}`}
                      >
                        {selected.includes(pet.id) ? "已选" : "选择"}
                      </button>
                      <Link
                        href={`/pets/${pet.id}`}
                        className="truncate text-base font-semibold transition-colors hover:text-accent"
                      >
                        {pet.name}
                      </Link>
                      <span
                        className={`badge ${pet.baseImage ? "badge-success" : "badge-warning"}`}
                      >
                        {pet.baseImage ? "形象已就绪" : "待生成基准图"}
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon style={{ fontSize: "0.8rem" }} />
                        职业卡 {pet.cards.length}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <FilmIcon style={{ fontSize: "0.8rem" }} />
                        动作 {pet.actions.filter((a) => a.videoUrl).length}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <Link href={`/pets/${pet.id}`} className="icon-link">
                        进入工作台 <ArrowRightIcon />
                      </Link>
                      <Link href={`/share/${pet.id}`} className="icon-link">
                        分享页 <ExternalIcon />
                      </Link>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel panel-pad flex flex-col gap-5 fade-up">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="section-title">合照 / PK 海报</h2>
            <p className="section-subtitle">
              勾选 {GROUP_MIN_PETS}—{GROUP_MAX_PETS} 只已生成基准形象的宠物，一起同框或对战。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-neutral">
              已选 {selected.length} / {GROUP_MAX_PETS}
            </span>
            <ExportDataButton
              apiPath="/api/pets/groups"
              fileName="visual-gen-groups.json"
              label="导出合照数据"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="tabs">
            <button
              type="button"
              onClick={() => setGroupMode("photo")}
              className={`tab ${groupMode === "photo" ? "tab-active" : ""}`}
            >
              大合照
            </button>
            <button
              type="button"
              onClick={() => setGroupMode("pk")}
              className={`tab ${groupMode === "pk" ? "tab-active" : ""}`}
            >
              PK 海报
            </button>
          </div>
          <input
            value={groupPrompt}
            onChange={(e) => setGroupPrompt(e.target.value)}
            maxLength={GROUP_PROMPT_MAX_LENGTH}
            placeholder="自定义画面描述（可选，留空用默认构图）"
            aria-label="合照描述"
            className="field !w-auto flex-1"
          />
          <button
            type="button"
            onClick={() => void handleGenerateGroup()}
            disabled={groupBusy || busy}
            className="btn btn-primary btn-sm"
          >
            {groupBusy ? (
              <SpinnerIcon className="spin-slow" />
            ) : (
              <SparkIcon />
            )}
            {groupBusy
              ? "生成中…"
              : groupMode === "photo"
                ? "生成合照"
                : "生成 PK 海报"}
          </button>
        </div>

        {groups.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {groups.map((group) => (
              <div key={group.id} className="generation-card flex flex-col gap-3">
                <div className="media-frame relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={group.imageUrl} alt="宠物合照" className="w-full" />
                  {group.mode === "pk" && (
                    <span
                      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-4xl font-black italic text-white drop-shadow-[0_3px_10px_rgba(0,0,0,0.8)]"
                      aria-hidden="true"
                    >
                      VS
                    </span>
                  )}
                </div>
                <div className="card-actions text-xs">
                  <span className="badge badge-neutral">
                    {group.mode === "pk" ? "PK 海报" : "大合照"}
                  </span>
                  <Link href={`/share/group/${group.id}`} className="icon-link">
                    分享页 <ExternalIcon />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGroup(group.id)}
                    className="icon-link !text-danger"
                  >
                    <TrashIcon /> 删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-faint">还没有合照，勾选上方宠物后点「生成」。</p>
        )}
      </section>
    </main>
  );
}
