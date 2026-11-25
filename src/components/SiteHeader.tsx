"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { selectSkin } from "@/app/skin-action";
import { NAV } from "@/lib/site";
import { SKINS, SKIN_STORAGE_KEY, type SkinId } from "@/lib/skins";

const isActive = (pathname: string, href: string): boolean =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

type ViewTransitionHandle = {
  ready?: Promise<void>;
  updateCallbackDone?: Promise<void>;
  finished: Promise<void>;
};

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => Promise<void> | void) => ViewTransitionHandle;
};

const waitForSkinCommit = (targetSkin: SkinId, timeoutMs = 280): Promise<void> =>
  new Promise((resolve) => {
    const root = document.documentElement;

    const waitSheetAndFinish = () => {
      const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
      const pendingLink = links.find((l) => l.href.includes("/skins/") && !l.sheet);
      if (!pendingLink) {
        window.setTimeout(resolve, 0);
        return;
      }
      let doneCalled = false;
      const done = () => {
        if (doneCalled) return;
        doneCalled = true;
        window.clearTimeout(sheetTimer);
        window.setTimeout(resolve, 0);
      };
      pendingLink.addEventListener("load", done, { once: true });
      pendingLink.addEventListener("error", done, { once: true });
      const sheetTimer = window.setTimeout(done, 180);
    };

    if (root.dataset.skin === targetSkin) {
      waitSheetAndFinish();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timer);
      waitSheetAndFinish();
    };

    const observer = new MutationObserver(() => {
      if (root.dataset.skin === targetSkin) finish();
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-skin"] });
    const timer = window.setTimeout(finish, timeoutMs);
  });

export default function SiteHeader({
  skin,
  altStylesheet,
}: {
  skin: SkinId;
  altStylesheet?: string;
}) {
  const ink = skin === "ink";
  const next = SKINS[(SKINS.findIndex((entry) => entry.id === skin) + 1) % SKINS.length];
  const [pending, startTransition] = useTransition();
  const [transitioning, setTransitioning] = useState(false);
  const [failed, setFailed] = useState(false);
  const pathname = usePathname();
  const [isMac, setIsMac] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const prefetchedRef = useRef<string>("");

  useEffect(() => {
    setIsMac(/(Mac|iPhone|iPod|iPad)/i.test(navigator.userAgent));
  }, []);

  const warmAltStylesheet = () => {
    if (!altStylesheet || prefetchedRef.current === altStylesheet) return;
    const willFlipSheet = (skin === "ink") !== (next.id === "ink");
    if (!willFlipSheet) return;
    prefetchedRef.current = altStylesheet;
    fetch(altStylesheet, { cache: "force-cache" }).catch(() => undefined);
  };

  const cycleSkin = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (pending || transitioning) return;
    warmAltStylesheet();
    setFailed(false);

    const persistLocal = () => {
      try {
        localStorage.setItem(SKIN_STORAGE_KEY, next.id);
      } catch {
        /* Cookie already saved. */
      }
    };

    const doc = document as ViewTransitionDoc;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!doc.startViewTransition || reduced) {
      startTransition(async () => {
        try {
          await selectSkin(next.id);
          persistLocal();
        } catch {
          setFailed(true);
        }
      });
      return;
    }

    const btn = toggleRef.current;
    const rect = btn?.getBoundingClientRect();
    const x =
      event.clientX > 0
        ? event.clientX
        : rect
          ? rect.left + rect.width / 2
          : window.innerWidth - 48;
    const y =
      event.clientY > 0
        ? event.clientY
        : rect
          ? rect.top + rect.height / 2
          : 28;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const root = document.documentElement;
    root.style.setProperty("--vt-x", `${Math.round(x)}px`);
    root.style.setProperty("--vt-y", `${Math.round(y)}px`);
    root.style.setProperty("--vt-r", `${Math.ceil(maxRadius)}px`);
    root.setAttribute("data-vt-skin", "1");
    setTransitioning(true);

    const cleanup = () => {
      root.removeAttribute("data-vt-skin");
      setTransitioning(false);
    };

    try {
      const vt = doc.startViewTransition(async () => {
        try {
          await selectSkin(next.id);
          persistLocal();
          await waitForSkinCommit(next.id);
        } catch {
          setFailed(true);
        }
      });
      vt.updateCallbackDone?.catch(() => undefined);
      vt.ready?.catch(() => undefined);
      vt.finished.catch(() => undefined).finally(cleanup);
    } catch {
      cleanup();
      startTransition(async () => {
        try {
          await selectSkin(next.id);
          persistLocal();
        } catch {
          setFailed(true);
        }
      });
    }
  };

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link className="brand" href="/" aria-label="Kyou Blog 首页">
          {ink ? <>
            <img src="/img/logo.svg" alt="" width="32" height="32" className="brand__logo" />
            <span className="brand__title">Kyou <span>Blog</span></span>
          </> : <>
            <span className="brand__word">KYOU</span>
            <span className="brand__dot" aria-hidden="true" />
          </>}
        </Link>

        <nav className="nav" aria-label="主导航">
          {NAV.map((item, idx) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "is-active" : undefined}
                aria-current={active ? "page" : undefined}
              >
                {!ink && <span className="nav__idx" aria-hidden="true">
                  0{idx + 1}
                </span>}
                <span>{ink ? item.inkLabel : item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="site-header__right">
          <button
            ref={toggleRef}
            type="button"
            className="skin-toggle"
            data-magnetic
            onPointerEnter={warmAltStylesheet}
            onFocus={warmAltStylesheet}
            onClick={cycleSkin}
            disabled={pending || transitioning}
            aria-label={`切换皮肤，当前${SKINS.find((entry) => entry.id === skin)?.label}，切换到${next.label}`}
            title={`切换到${next.label}`}
          >
            <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
              <circle
                cx="10"
                cy="10"
                r="7.1"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path d="M10 2.9a7.1 7.1 0 0 0 0 14.2z" fill="currentColor" />
            </svg>
          </button>
          {failed && <span role="alert">切换失败，请重试。</span>}
          <button
            type="button"
            className="search-trigger"
            data-magnetic
            onClick={() => window.dispatchEvent(new Event("open-search"))}
            aria-label="搜索笔记"
          >
            {ink ? <><span aria-hidden="true">🔍</span><span className="search-trigger__text">搜索</span></> : <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="M20 20l-3.8-3.8" />
            </svg>}
            <kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
          </button>
          {ink && <a className="nav-link nav-link--ext" href="https://github.com/Kyou12138" target="_blank" rel="noreferrer">GitHub</a>}
        </div>
      </div>
    </header>
  );
}
