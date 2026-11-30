"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PawIcon, SparkIcon } from "./icons";

const NAV = [
  { href: "/studio", label: "创作台", icon: SparkIcon },
  { href: "/pets", label: "宠物分身", icon: PawIcon },
];

export function SiteHeader() {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === "/studio") {
      return pathname.startsWith("/studio");
    }
    return pathname.startsWith(href) || pathname.startsWith("/share");
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-label="Visual Gen 首页">
          <span className="brand-mark">
            <SparkIcon style={{ fontSize: "1.1rem" }} />
          </span>
          <span className="brand-name">
            Visual<span>Gen</span>
          </span>
          <span className="brand-tag">BETA</span>
        </Link>

        <nav className="nav" aria-label="主导航">
          {NAV.map(({ href, label, icon: NavIcon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-link${isActive(href) ? " nav-link-active" : ""}`}
              aria-current={isActive(href) ? "page" : undefined}
            >
              <NavIcon style={{ fontSize: "0.95rem" }} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
