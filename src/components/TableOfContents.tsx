"use client";

import { useEffect, useRef, useState } from "react";
import type { HeadingItem } from "@/lib/markdown";

type Props = {
  headings: HeadingItem[];
};

export default function TableOfContents({ headings }: Props) {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? "");
  const [rail, setRail] = useState<{ top: number; height: number } | null>(null);
  const tocRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (headings.length === 0) return;

    const elements = document.querySelectorAll<HTMLElement>(".prose h2, .prose h3");
    const findActive = () => {
      if (elements.length === 0) return;

      const topOffset = 130;
      let current = elements[0].id;

      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= topOffset) {
          current = el.id;
        } else {
          break;
        }
      }

      setActiveId(current);
    };

    let rafId = 0;
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(findActive);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    findActive();

    const mobileDetails = document.querySelector<HTMLDetailsElement>(".toc-mobile");
    const onMobileClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === "A" && mobileDetails) {
        mobileDetails.open = false;
      }
    };
    mobileDetails?.addEventListener("click", onMobileClick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      mobileDetails?.removeEventListener("click", onMobileClick);
    };
  }, [headings]);

  // 高亮小节变化时：同步物理游标位移、让大纲容器滚动跟随，并更新移动端激活态
  useEffect(() => {
    const syncRail = () => {
      if (!activeId || !listRef.current) return;
      const activeEl = listRef.current.querySelector<HTMLElement>(
        `a[href="#${CSS.escape(activeId)}"]`,
      );
      if (activeEl && activeEl.offsetHeight > 0) {
        setRail({ top: activeEl.offsetTop, height: activeEl.offsetHeight });
      }
    };

    syncRail();
    window.addEventListener("resize", syncRail);

    if (activeId && tocRef.current) {
      const activeEl = tocRef.current.querySelector<HTMLElement>(
        `a[href="#${CSS.escape(activeId)}"]`,
      );
      const toc = tocRef.current;
      if (activeEl && toc.clientHeight) {
        const row = activeEl.getBoundingClientRect();
        const box = toc.getBoundingClientRect();
        if (row.bottom > box.bottom) toc.scrollTop += row.bottom - box.bottom;
        else if (row.top < box.top) toc.scrollTop -= box.top - row.top;
      }
    }

    const mobileLinks = document.querySelectorAll<HTMLAnchorElement>(".toc-mobile .toc__item a");
    mobileLinks.forEach((a) => {
      const targetId = a.getAttribute("href")?.slice(1);
      if (targetId === activeId) {
        a.classList.add("is-active");
      } else {
        a.classList.remove("is-active");
      }
    });

    return () => window.removeEventListener("resize", syncRail);
  }, [activeId, headings]);

  if (headings.length <= 1) return null;

  const activeIdx = Math.max(
    0,
    headings.findIndex((h) => h.id === activeId),
  );

  return (
    <nav ref={tocRef} className="toc" aria-label="笔记目录">
      <div className="toc__head">
        <p className="toc__title">目录</p>
        <span className="toc__counter" aria-hidden="true">
          {String(activeIdx + 1).padStart(2, "0")} / {String(headings.length).padStart(2, "0")}
        </span>
      </div>
      <ol ref={listRef} className="toc__list" data-rail={rail ? "1" : undefined}>
        {rail && (
          <span
            className="toc__rail"
            aria-hidden="true"
            style={{
              transform: `translateY(${rail.top}px)`,
              height: `${rail.height}px`,
            }}
          />
        )}
        {headings.map((heading) => {
          const isActive = heading.id === activeId;
          return (
            <li
              key={heading.id}
              className={`toc__item toc__item--h${heading.level}${isActive ? " is-active" : ""}`}
            >
              <a
                href={`#${heading.id}`}
                className={isActive ? "is-active" : undefined}
                aria-current={isActive ? "location" : undefined}
              >
                {heading.text}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
