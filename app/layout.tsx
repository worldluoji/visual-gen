import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Visual Gen · MiniMax AI 创作台",
    template: "%s · Visual Gen",
  },
  description:
    "基于 MiniMax 的图片与视频生成工具：文生图、图生图、图生视频、视频续生，并支持宠物 AI 分身。",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a11" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-CN"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<div className="site-header min-h-15" aria-hidden="true" />}>
          <SiteHeader />
        </Suspense>
        <div className="flex-1">{children}</div>
        <footer className="site-footer">
          © 2026 Visual Gen ·{" "}
          <a
            href="https://github.com/worldluoji/visual-gen/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
          >
            MIT 开源
          </a>{" "}
          · Powered by MiniMax
        </footer>
      </body>
    </html>
  );
}
