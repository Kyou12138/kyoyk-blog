"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type IndexItem = {
  title: string;
  href: string;
  tags: string[];
  excerpt: string;
  isCommand?: boolean;
};

const QUICK_ROUTES: IndexItem[] = [
  {
    title: "✦ 蓝图解构重绘本页 · Blueprint Swarm",
    href: "#swarm",
    tags: ["action"],
    excerpt: "召唤多智能体光标以 CAD 标尺、拉框测绘与流式键入现场重构当前页面 (Alt+Shift+S)",
    isCommand: true,
  },
  { title: "首页 · 知识拓扑", href: "/", tags: ["route"], excerpt: "返回站点首页与交互知识图谱", isCommand: true },
  { title: "全部笔记账册", href: "/blog", tags: ["route"], excerpt: "按年份归档与多标签筛选全部技术笔记", isCommand: true },
  { title: "标签索引", href: "/blog/tags", tags: ["route"], excerpt: "浏览全站自由多值标签分布", isCommand: true },
  { title: "工具与开源外设", href: "/proj", tags: ["route"], excerpt: "自研 AI 原生系统与全栈应用矩阵", isCommand: true },
  { title: "Colophon · 技术栈", href: "/colophon", tags: ["route"], excerpt: "本站工程选型、鉴权架构与排版决策", isCommand: true },
  { title: "服务器状态", href: "/status", tags: ["route"], excerpt: "查看边缘与沙箱节点在线汇总", isCommand: true },
  { title: "关于 Kythron", href: "/about", tags: ["route"], excerpt: "个人数字档案与边界守望记录", isCommand: true },
  { title: "后台管理台", href: "/admin", tags: ["admin"], excerpt: "写作、私有笔记与服务器监控入口", isCommand: true },
];

let sessionCache: IndexItem[] | null = null;

const escapeRegExp = (raw: string): string => raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const highlightTokens = (text: string, tokens: string[]): React.ReactNode => {
  const valid = tokens.filter(Boolean);
  if (!text || valid.length === 0) return text;
  const pattern = new RegExp(`(${valid.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(pattern);
  if (parts.length <= 1) return text;
  const lowerSet = new Set(valid.map((t) => t.toLowerCase()));
  return parts.map((part, idx) =>
    lowerSet.has(part.toLowerCase()) ? <mark key={idx}>{part}</mark> : part,
  );
};

/** 全局检索与速跳面板：Ctrl/Cmd+K 唤起，会话级缓存实现二次秒开并后台静默刷新。 */
export default function SearchPalette({ ink }: { ink: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<IndexItem[] | null>(sessionCache);
  const [active, setActive] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    const onOpen = () => setOpen(true);

    window.addEventListener("keydown", onKey);
    window.addEventListener("open-search", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-search", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current!;
    const trigger = document.activeElement;
    const controller = new AbortController();

    dialog.showModal();
    requestAnimationFrame(() => inputRef.current?.focus());
    setActive(0);
    setLoadFailed(false);
    if (sessionCache) {
      setItems(sessionCache);
    } else {
      setItems(null);
    }

    fetch("/api/search-index", { cache: "no-store", signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<IndexItem[]>;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          sessionCache = data;
          setItems(data);
          setLoadFailed(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && !sessionCache) {
          setLoadFailed(true);
        }
      });

    return () => {
      controller.abort();
      dialog.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  const { results, tokens } = useMemo(() => {
    const trimmed = query.trim();
    const commandMode = trimmed.startsWith(">") || trimmed.startsWith("/");
    const cleanQuery = commandMode ? trimmed.slice(1).trim() : trimmed;
    const queryTokens = cleanQuery.toLowerCase().split(/\s+/).filter(Boolean);

    if (commandMode) {
      const matchedRoutes = QUICK_ROUTES.filter((route) => {
        if (queryTokens.length === 0) return true;
        const hay = `${route.title} ${route.href} ${route.excerpt}`.toLowerCase();
        return queryTokens.every((tk) => hay.includes(tk));
      });
      return { results: matchedRoutes, tokens: queryTokens };
    }

    if (!items) return { results: [] as IndexItem[], tokens: queryTokens };
    if (queryTokens.length === 0) return { results: items.slice(0, 8), tokens: [] as string[] };

    const scored = items
      .map((item) => {
        const title = item.title.toLowerCase();
        const tags = item.tags.join(" ").toLowerCase();
        const body = item.excerpt.toLowerCase();
        let score = 0;
        for (const tk of queryTokens) {
          const inTitle = title.includes(tk);
          const inTags = tags.includes(tk);
          const inBody = body.includes(tk);
          if (!inTitle && !inTags && !inBody) return { item, score: 0 };
          score += (inTitle ? 4 : 0) + (inTags ? 2.5 : 0) + (inBody ? 1 : 0);
        }
        return { item, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    return {
      results: scored.slice(0, 10).map((entry) => entry.item),
      tokens: queryTokens,
    };
  }, [items, query]);

  useEffect(() => {
    const activeBtn = listRef.current?.querySelector<HTMLElement>(".palette__item.is-active");
    activeBtn?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (item: IndexItem) => {
    setOpen(false);
    setQuery("");
    if (item.href === "#swarm") {
      window.setTimeout(() => {
        window.dispatchEvent(new Event("launch-blueprint-swarm"));
      }, 60);
      return;
    }
    router.push(item.href);
  };

  const onInputKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => (results.length ? (value + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => (results.length ? (value - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      go(results[active]);
    }
  };

  if (!open) return null;

  const isCommandMode = query.trim().startsWith(">") || query.trim().startsWith("/");

  return (
    <dialog
      className="palette"
      ref={dialogRef}
      aria-label="搜索笔记"
      onCancel={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="palette__panel">
        <div className="palette__field">
          {ink ? (
            <span aria-hidden="true">{isCommandMode ? "⌘" : "🔍"}</span>
          ) : (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="palette__icon"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="M20 20l-3.8-3.8" />
            </svg>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
            placeholder="搜索笔记关键词（空格分词），或输入 > 跳转页面…"
            aria-label="搜索关键词"
          />
          <button type="button" className="palette__esc" onClick={() => setOpen(false)}>
            {ink ? "Esc" : "关闭"}
          </button>
        </div>

        <ul ref={listRef} className="palette__list">
          {!isCommandMode && items === null && (
            <li role="status" className="palette__empty">
              {loadFailed ? "搜索暂不可用，请重新打开重试。" : "索引加载中…"}
            </li>
          )}
          {(isCommandMode || items !== null) && results.length === 0 && (
            <li className="palette__empty">无匹配笔记</li>
          )}
          {results.map((item, index) => (
            <li key={item.href}>
              <button
                type="button"
                className={index === active ? "palette__item is-active" : "palette__item"}
                onMouseEnter={() => setActive(index)}
                onClick={() => go(item)}
              >
                {!ink && (
                  <span className="palette__num" aria-hidden="true">
                    {item.isCommand ? "→" : String(index + 1).padStart(2, "0")}
                  </span>
                )}
                <span className="palette__body">
                  <span className="palette__title">{highlightTokens(item.title, tokens)}</span>
                  {item.excerpt && (
                    <span className="palette__excerpt">
                      {highlightTokens(item.excerpt, tokens)}
                    </span>
                  )}
                </span>
                {item.isCommand ? (
                  <span className="palette__tags">
                    {item.href === "#swarm" ? "Alt+Shift+S" : item.href}
                  </span>
                ) : (
                  item.tags.length > 0 && (
                    <span className="palette__tags">
                      {ink ? item.tags.join(" · ") : item.tags.slice(0, 2).join(" / ")}
                    </span>
                  )
                )}
              </button>
            </li>
          ))}
        </ul>

        <div className="palette__foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            {ink && " 选择"}
          </span>
          <span>
            <kbd>↵</kbd>
            {ink && " 打开"}
          </span>
          <span>
            <kbd>&gt;</kbd> 导航
          </span>
          <span>{ink ? <><kbd>Ctrl</kbd> <kbd>K</kbd> 开关</> : <kbd>ESC</kbd>}</span>
        </div>
      </div>
    </dialog>
  );
}
