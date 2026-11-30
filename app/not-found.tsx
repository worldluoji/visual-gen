import Link from "next/link";
import { ArrowLeftIcon, PawIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <main className="page-shell flex items-center justify-center">
      <div className="panel panel-pad flex max-w-md flex-col items-center gap-4 text-center">
        <span className="empty-state-icon">
          <PawIcon style={{ fontSize: "1.5rem" }} />
        </span>
        <h1 className="text-xl font-semibold tracking-tight">这里什么都没有</h1>
        <p className="text-sm leading-relaxed text-muted">
          链接可能已失效，或这只分身还没准备好。回到创作台重新开始吧。
        </p>
        <Link href="/" className="btn btn-primary">
          <ArrowLeftIcon /> 返回首页
        </Link>
      </div>
    </main>
  );
}
