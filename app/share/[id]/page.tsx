import Link from "next/link";
import { notFound } from "next/navigation";
import { findPet, readPets, recordPetView, type Pet } from "@/lib/pets";
import {
  findAction,
  findProfession,
  memeCaption,
} from "@/lib/pet-templates";
import { CopyLinkButton } from "@/components/copy-link-button";
import { DownloadAllButton } from "@/components/download-all-button";
import { LightboxImage } from "@/components/lightbox-image";
import {
  ArrowRightIcon,
  CameraIcon,
  FilmIcon,
  ImageIcon,
  PawIcon,
  SparkIcon,
} from "@/components/icons";
import { MemeCard } from "../../pets/meme-card";

// 分享页读取本地 data/pets.json，必须按请求实时渲染
export const dynamic = "force-dynamic";

// 只展示已生成内容的模板名，避免把内部 id 暴露到分享页
function generatedCards(pet: Pet) {
  return pet.cards
    .map((card) => ({
      id: card.templateId,
      name: findProfession(card.templateId)?.name ?? card.templateId,
      cardUrl: card.cardUrl,
      memeUrl: card.memeUrl,
    }))
    .filter((card) => card.cardUrl || card.memeUrl);
}

export default async function SharePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pets = await readPets();
  const pet = findPet(pets, id);
  if (!pet) {
    notFound();
  }
  // 浏览量计数失败不影响页面渲染
  let viewCount = pet.views ?? 0;
  try {
    if (await recordPetView(id)) {
      viewCount += 1;
    }
  } catch {
    // 静默
  }
  const cards = generatedCards(pet);
  const videos = pet.actions.filter((a) => a.videoUrl);

  return (
    <main className="page-shell">
      <section className="panel relative overflow-hidden p-6 sm:p-8 fade-up">
        <span
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-60 blur-3xl"
          style={{ background: "var(--accent-soft)" }}
          aria-hidden="true"
        />
        <div className="relative grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex flex-col gap-4">
            <span className="eyebrow">AI Avatar · Share</span>
            <h1 className="hero-title">
              这是 <span className="gradient-text">{pet.name}</span> 的 AI 分身
            </h1>
            <p className="hero-subtitle">
              职业卡、表情包与动作小剧场，全部由 MiniMax 基于几张照片生成。点开看看它又解锁了什么新身份。
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className="badge badge-neutral">被浏览 {viewCount} 次</span>
              <CopyLinkButton path={`/share/${id}`} label="复制此页链接" />
              <Link href="/pets" className="btn btn-primary">
                <PawIcon /> 也做我的分身 <ArrowRightIcon />
              </Link>
            </div>
          </div>

          {pet.baseImage && (
            <div className="mx-auto w-full max-w-[18rem] rotate-1">
              <LightboxImage
                src={pet.baseImage}
                alt={`${pet.name}的标准形象`}
                className="aspect-square w-full"
                caption={`${pet.name} · 基准形象`}
              />
            </div>
          )}
        </div>
      </section>

      <div className="mt-8 grid grid-cols-3 gap-3 fade-up">
        <div className="stat">
          <span className="stat-value">{cards.filter((c) => c.cardUrl).length}</span>
          <span className="stat-label"><ImageIcon /> 职业卡</span>
        </div>
        <div className="stat">
          <span className="stat-value">{cards.filter((c) => c.memeUrl).length}</span>
          <span className="stat-label"><CameraIcon /> 表情包</span>
        </div>
        <div className="stat">
          <span className="stat-value">{videos.length}</span>
          <span className="stat-label"><FilmIcon /> 小剧场</span>
        </div>
      </div>

      <section className="mt-12 flex flex-col gap-4 fade-up">
        <div className="panel-header !mb-0">
          <div className="flex flex-col gap-1">
            <h2 className="section-title">职业卡与表情包</h2>
            <p className="section-subtitle">每个身份都是一次独立创作，点击图片可放大。</p>
          </div>
          <DownloadAllButton
            urls={cards.flatMap((c) => [c.cardUrl, c.memeUrl])}
            label="下载图片"
          />
        </div>
        {cards.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon"><ImageIcon style={{ fontSize: "1.35rem" }} /></span>
            还没有职业卡。
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map((card) => (
              <div key={card.id} className="generation-card">
                <div className="flex items-center gap-2">
                  <SparkIcon style={{ color: "var(--accent)" }} />
                  <span className="text-sm font-semibold">{card.name}</span>
                </div>
                <div className="grid gap-3">
                  {card.cardUrl && (
                    <LightboxImage
                      src={card.cardUrl}
                      alt={`${pet.name}的${card.name}职业卡`}
                      className="aspect-square w-full"
                    />
                  )}
                  {card.memeUrl && (
                    <MemeCard
                      src={card.memeUrl}
                      caption={memeCaption(pet.name, card.name)}
                      fileName={`${pet.name}-${card.name}-表情包.png`}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-12 flex flex-col gap-4 fade-up">
        <div className="panel-header !mb-0">
          <div className="flex flex-col gap-1">
            <h2 className="section-title">宠物小剧场</h2>
            <p className="section-subtitle">点头、卖萌、耍赖……它比你想的更戏多。</p>
          </div>
          <DownloadAllButton
            urls={videos.map((v) => v.videoUrl)}
            label="下载视频"
          />
        </div>
        {videos.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon"><FilmIcon style={{ fontSize: "1.35rem" }} /></span>
            还没有动作视频。
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {videos.map((state) => (
              <div key={state.actionId} className="generation-card media-card">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <FilmIcon style={{ color: "var(--accent)" }} />
                    {findAction(state.actionId)?.name ?? state.actionId}
                  </span>
                  <span className="badge badge-success">已生成</span>
                </div>
                <div className="media-frame aspect-video">
                  <video
                    src={state.videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel panel-pad mt-12 flex flex-col items-center gap-3 text-center fade-up">
        <span className="empty-state-icon">
          <PawIcon style={{ fontSize: "1.35rem" }} />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">想拥有一只同款分身？</h2>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          上传几张照片，就能生成你的专属职业卡、表情包与动作视频。
        </p>
        <Link href="/pets" className="btn btn-primary">
          开始创作 <ArrowRightIcon />
        </Link>
      </section>
    </main>
  );
}
