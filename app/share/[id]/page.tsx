import Link from "next/link";
import { notFound } from "next/navigation";
import { findPet, readPets, type Pet } from "@/lib/pets";
import {
  findAction,
  findProfession,
  memeCaption,
} from "@/lib/pet-templates";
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
  const cards = generatedCards(pet);
  const videos = pet.actions.filter((a) => a.videoUrl);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs text-zinc-500">宠物职业卡 · 小剧场</p>
          <h1 className="text-2xl font-semibold tracking-tight">{pet.name}</h1>
        </div>
        <Link href="/pets" className="text-sm text-zinc-500 hover:underline">
          也做我的分身 →
        </Link>
      </div>

      {pet.baseImage && (
        <img
          src={pet.baseImage}
          alt={`${pet.name}的标准形象`}
          className="aspect-square w-full max-w-xs rounded-xl object-cover"
        />
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">职业卡</h2>
        {cards.length === 0 ? (
          <p className="text-sm text-zinc-500">还没有职业卡。</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {cards.map((card) => (
              <div
                key={card.id}
                className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800"
              >
                <span className="font-medium">{card.name}</span>
                {card.cardUrl && (
                  <img
                    src={card.cardUrl}
                    alt={`${pet.name}的${card.name}职业卡`}
                    className="aspect-square w-full rounded-lg object-cover"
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
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">宠物小剧场</h2>
        {videos.length === 0 ? (
          <p className="text-sm text-zinc-500">还没有动作视频。</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {videos.map((state) => (
              <div
                key={state.actionId}
                className="flex flex-col gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800"
              >
                <span className="text-sm font-medium">
                  {findAction(state.actionId)?.name ?? state.actionId}
                </span>
                <video
                  src={state.videoUrl}
                  controls
                  playsInline
                  className="w-full rounded-lg bg-black"
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
