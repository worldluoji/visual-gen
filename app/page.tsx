import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import {
  ArrowRightIcon,
  CameraIcon,
  ImageIcon,
  PawIcon,
  SparkIcon,
  VideoIcon,
} from "@/components/icons";

export const metadata = {
  title: "AI 创作与宠物分身",
};

interface PathCard {
  href: string;
  eyebrow: string;
  title: string;
  desc: string;
  points: string[];
  cta: string;
  icons: ComponentType<SVGProps<SVGSVGElement>>[];
}

const PATHS: readonly PathCard[] = [
  {
    href: "/studio",
    eyebrow: "CREATION STUDIO",
    title: "通用 AI 创作",
    desc: "把一句话变成图片或短片。支持文生图、图生图、图生视频与续生，风格、尺寸、数量自由控制。",
    points: [
      "16 种画风预设与自定义风格",
      "1K / 2K / 4K 尺寸，图生视频首尾帧",
      "生成历史、收藏置顶与参数记忆",
    ],
    cta: "进入创作台",
    icons: [SparkIcon, ImageIcon, VideoIcon],
  },
  {
    href: "/pets",
    eyebrow: "PET AVATAR STUDIO",
    title: "AI 宠物分身",
    desc: "给毛孩子一个 AI 身份。上传几张照片得到统一基准形象，解锁职业卡、表情包与动作小剧场。",
    points: [
      "3—5 张照片生成统一基准形象",
      "6 个职业模板与带中文字幕的表情包",
      "动作视频与只读分享页",
    ],
    cta: "开始制作",
    icons: [PawIcon, CameraIcon, VideoIcon],
  },
];

export default function Home() {
  return (
    <main className="page-shell flex flex-col gap-10">
      <section className="fade-up flex flex-col items-center gap-3 text-center">
        <span className="eyebrow">Visual Gen</span>
        <h1 className="hero-title">
          今天，<span className="gradient-text">想创作什么？</span>
        </h1>
        <p className="hero-subtitle max-w-2xl">
          通用 AI 生图与宠物 AI 分身，两条路径任选一条开始。
        </p>
      </section>

      <section className="grid gap-5 fade-up sm:grid-cols-2">
        {PATHS.map((path) => (
          <article key={path.href} className="generation-card gap-5 p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="badge badge-neutral">{path.eyebrow}</span>
              <div className="flex items-center gap-1">
                {path.icons.map((Icon, i) => (
                  <span
                    key={i}
                    className="flex h-9 w-9 items-center justify-center rounded-lg"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    <Icon style={{ fontSize: "1.05rem" }} />
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="section-title">{path.title}</h2>
              <p className="text-sm leading-relaxed text-muted">{path.desc}</p>
            </div>

            <ul className="flex flex-col gap-2 text-sm text-soft">
              {path.points.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  {point}
                </li>
              ))}
            </ul>

            <div className="mt-auto pt-1">
              <Link href={path.href} className="btn btn-primary w-full justify-center">
                {path.cta} <ArrowRightIcon />
              </Link>
            </div>
          </article>
        ))}
      </section>

      <p className="text-center text-xs text-faint fade-up">
        两条路径共用每日生成额度与浏览器本地偏好；作品记录与宠物数据各自独立保存。
      </p>
    </main>
  );
}
