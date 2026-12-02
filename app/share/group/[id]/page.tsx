import Link from "next/link";
import { notFound } from "next/navigation";
import { readGroups } from "@/lib/pet-groups";
import { findPet, readPets } from "@/lib/pets";
import { CopyLinkButton } from "@/components/copy-link-button";
import { DownloadAllButton } from "@/components/download-all-button";
import { ArrowRightIcon, PawIcon, SparkIcon } from "@/components/icons";

// 与单宠物分享页一致：按请求读取本地数据，必须实时渲染
export const dynamic = "force-dynamic";

export default async function GroupSharePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const groups = await readGroups();
  const group = groups.find((item) => item.id === id);
  if (!group) {
    notFound();
  }
  const pets = await readPets();
  const members = group.petIds
    .map((petId) => findPet(pets, petId))
    .filter((pet): pet is NonNullable<typeof pet> => Boolean(pet));
  const isPk = group.mode === "pk";

  return (
    <main className="page-shell">
      <section className="panel relative overflow-hidden p-6 sm:p-8 fade-up">
        <span
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-60 blur-3xl"
          style={{ background: "var(--accent-soft)" }}
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <span className="eyebrow">AI Avatar · Group</span>
            <h1 className="hero-title">
              {isPk ? (
                <>
                  <span className="gradient-text">宠物对决</span>开场
                </>
              ) : (
                <>
                  <span className="gradient-text">宠物大合照</span>，同框出镜
                </>
              )}
            </h1>
            <p className="hero-subtitle">
              {members.length > 0
                ? members.map((pet) => pet.name).join(" · ")
                : "伙伴们"}
              ，由 MiniMax 以各自基准形象为参考生成。
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className="badge badge-neutral">
                {isPk ? "PK 海报" : "合照"} · {members.length} 只宠物
              </span>
              <CopyLinkButton path={`/share/group/${id}`} label="复制此页链接" />
              <DownloadAllButton urls={[group.imageUrl]} label="下载图片" />
              <Link href="/pets" className="btn btn-primary">
                <PawIcon /> 也做我的分身 <ArrowRightIcon />
              </Link>
            </div>
          </div>

          <div className="media-frame relative w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={group.imageUrl}
              alt={isPk ? "宠物对决海报" : "宠物大合照"}
              className="mx-auto max-h-[72dvh] w-auto max-w-full object-contain"
            />
            {isPk && (
              <span
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-5xl font-black italic tracking-widest text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] sm:text-7xl"
                aria-hidden="true"
              >
                VS
              </span>
            )}
          </div>

          {group.prompt && (
            <p className="flex items-start gap-2 text-sm text-muted">
              <SparkIcon className="mt-0.5 shrink-0" />
              {group.prompt}
            </p>
          )}

          {members.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((pet) => (
                <Link
                  key={pet.id}
                  href={`/share/${pet.id}`}
                  className="generation-card flex items-center gap-3 transition-colors hover:border-accent"
                >
                  <div className="media-frame h-14 w-14 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pet.baseImage ?? pet.photos[0]?.url} alt={pet.name} />
                  </div>
                  <span className="truncate text-sm font-semibold">{pet.name}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
