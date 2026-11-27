"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { isBlurry } from "@/lib/pet-clarity";
import { scoreDataUrl } from "@/lib/pet-clarity-browser";
import {
  PET_NAME_MAX_LENGTH,
  PET_PHOTO_MAX,
  PET_PHOTO_MIN,
  type Pet,
} from "@/lib/pet-types";

interface Upload {
  name: string;
  dataUrl: string;
  score: number;
}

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
  }, [refresh]);

  async function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    setError("");
    const files = Array.from(e.target.files ?? []).slice(0, PET_PHOTO_MAX);
    try {
      const next = await Promise.all(
        files.map(async (file) => {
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

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">宠物 AI 分身</h1>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          返回生图
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="flex flex-col gap-4 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex flex-col gap-1">
          <label htmlFor="pet-name" className="text-sm font-medium">宠物名字</label>
          <input
            id="pet-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={PET_NAME_MAX_LENGTH}
            placeholder="例如：旺财"
            className="rounded-lg border border-zinc-300 bg-white p-2 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            上传照片（{PET_PHOTO_MIN}—{PET_PHOTO_MAX} 张：正脸、全身、不同角度）
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={handleFiles}
            className="text-sm"
          />
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {uploads.map((upload, i) => (
              <li key={`${upload.name}-${i}`} className="rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                <img
                  src={upload.dataUrl}
                  alt={upload.name}
                  className="aspect-square w-full rounded-md object-cover"
                />
                <p className="mt-1 truncate text-xs text-zinc-500">{upload.name}</p>
                <p className={`text-xs ${isBlurry(upload.score) ? "text-amber-600" : "text-green-600"}`}>
                  清晰度 {Math.round(upload.score)}
                  {isBlurry(upload.score) ? " · 偏模糊，建议重拍" : " · 合格"}
                </p>
              </li>
            ))}
          </ul>
          {uploads.length > 0 && uploads.length < PET_PHOTO_MIN && (
            <p className="text-xs text-amber-600">还需要 {PET_PHOTO_MIN - uploads.length} 张</p>
          )}
        </div>

        <button
          type="submit"
          disabled={busy || uploads.length < PET_PHOTO_MIN || !name.trim()}
          className="w-fit rounded-lg bg-black px-4 py-2 text-sm text-white disabled:opacity-40 dark:bg-white dark:text-black"
        >
          {busy ? "创建中…" : "创建宠物分身"}
        </button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">我的宠物（{pets.length}）</h2>
        {pets.length === 0 ? (
          <p className="text-sm text-zinc-500">还没有宠物，上传照片开始吧。</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {pets.map((pet) => (
              <li key={pet.id} className="flex gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                <img
                  src={pet.baseImage ?? pet.photos[0]?.url}
                  alt={pet.name}
                  className="h-20 w-20 shrink-0 rounded-lg object-cover"
                />
                <div className="flex flex-col gap-1 text-sm">
                  <Link href={`/pets/${pet.id}`} className="font-medium hover:underline">
                    {pet.name}
                  </Link>
                  <span className="text-xs text-zinc-500">
                    {pet.baseImage ? "已生成基准形象" : "待生成基准形象"} · 职业卡 {pet.cards.length} 张 · 动作 {pet.actions.filter((a) => a.videoUrl).length} 个
                  </span>
                  <Link href={`/share/${pet.id}`} className="w-fit text-xs text-blue-600 hover:underline">
                    分享页 →
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
