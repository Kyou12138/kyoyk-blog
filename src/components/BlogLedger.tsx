"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { highlightTokens } from "@/components/SearchPalette";
import { dateParts, permalink } from "@/lib/format";
import type { PostSummary } from "@/lib/posts";

type BlogLedgerProps = {
  ink: boolean;
  initialPosts: PostSummary[];
  tags: Array<{ name: string; count: number }>;
  initialKeyword?: string;
  initialTag?: string;
};

export default function BlogLedger({
  ink,
  initialPosts,
  tags,
  initialKeyword = "",
  initialTag = "",
}: BlogLedgerProps) {
  const [keyword, setKeyword] = useState(initialKeyword);
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable) ||
        document.querySelector("dialog[open]")
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const tokens = useMemo(
    () => keyword.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [keyword],
  );

  const filteredPosts = useMemo(() => {
    let result = initialPosts;

    if (selectedTag) {
      result = result.filter((p) => p.tags.includes(selectedTag));
    }

    if (tokens.length > 0) {
      result = result.filter((p) => {
        const title = p.title.toLowerCase();
        const desc = p.description?.toLowerCase() ?? "";
        const excerpt = p.excerpt?.toLowerCase() ?? "";
        const tagText = p.tags.join(" ").toLowerCase();
        return tokens.every(
          (q) =>
            title.includes(q) || desc.includes(q) || excerpt.includes(q) || tagText.includes(q),
        );
      });
    }

    return result;
  }, [initialPosts, selectedTag, tokens]);

  const groups = useMemo(() => {
    const list: Array<{ year: string; posts: PostSummary[] }> = [];
    for (const post of filteredPosts) {
      const year = post.publishedAt ? dateParts(post.publishedAt).year : "草稿";
      const last = list.at(-1);
      if (last && last.year === year) {
        last.posts.push(post);
      } else {
        list.push({ year, posts: [post] });
      }
    }
    return list;
  }, [filteredPosts]);

  // The historical view labels years and rows exactly as it did (span + h2).
  const YearTag = (ink ? "span" : "h2") as "span" | "h2";
  const RowTag = (ink ? "h2" : "h3") as "h2" | "h3";

  const countText =
    filteredPosts.length === initialPosts.length
      ? `${initialPosts.length} 篇`
      : `${filteredPosts.length} / ${initialPosts.length} 篇`;

  return (
    <div className="blog-ledger">
      {ink ? (
        <div className="ledger-header">
          <div className="ledger-header__meta">
            <span className="ledger-header__dot" />
            <span className="ledger-header__tag">KNOWLEDGE VAULT // SYSTEM LEDGER</span>
            <span className="ledger-header__count">
              {filteredPosts.length} / {initialPosts.length} 篇
            </span>
          </div>
          <h1 className="ledger-header__title">技术笔记与系统知识库</h1>
          <p className="ledger-header__desc">
            涵盖全栈底层架构、MCP 协议、LLM 智能体流水线与系统工程实践的系统化思考。
          </p>
        </div>
      ) : (
        <header className="editorial-head">
          <h1 className="editorial-head__title">笔记</h1>
          <div className="editorial-head__aside">
            <span className="editorial-head__count">{countText}</span>
            <Link href="/blog/tags" className="editorial-head__link">
              标签 ({tags.length}) →
            </Link>
          </div>
        </header>
      )}

      <div className="ledger-toolbar" data-spotlight={ink ? "" : undefined}>
        <div className="ledger-search">
          {ink ? (
            <span className="ledger-search__icon" aria-hidden="true">
              🔍
            </span>
          ) : (
            <svg
              className="ledger-search__icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="m20 20-3.8-3.8" />
            </svg>
          )}
          <input
            ref={searchRef}
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (keyword) setKeyword("");
                else e.currentTarget.blur();
              }
            }}
            placeholder={
              ink
                ? "即时过滤笔记标题、描述或标签（支持空格分词）..."
                : "检索标题、摘要或标签（支持空格多词组合）…"
            }
            className="ledger-search__input"
            aria-label="即时过滤笔记"
          />
          {keyword ? (
            <button
              type="button"
              onClick={() => {
                setKeyword("");
                searchRef.current?.focus();
              }}
              className="ledger-search__clear"
              aria-label="清空搜索"
            >
              {ink ? "✕" : "清空"}
            </button>
          ) : (
            <kbd className="ledger-search__kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </div>

        <div className="ledger-tags" role="toolbar" aria-label="按标签筛选">
          <button
            type="button"
            className={`ledger-tag ${!selectedTag ? "is-active" : ""}`}
            aria-pressed={!selectedTag}
            onClick={() => setSelectedTag("")}
          >
            全部{" "}
            {ink ? (
              `(${initialPosts.length})`
            ) : (
              <span className="ledger-tag__num">{initialPosts.length}</span>
            )}
          </button>
          {tags.map((t) => {
            const active = selectedTag === t.name;
            return (
              <button
                key={t.name}
                type="button"
                className={`ledger-tag ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setSelectedTag(active ? "" : t.name)}
              >
                {t.name} <span className="ledger-tag__num">{t.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredPosts.length === 0 ? (
        <div className="ledger-empty">
          <p className="ledger-empty__text">没有匹配的笔记。</p>
          {(keyword || selectedTag) && (
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={() => {
                setKeyword("");
                setSelectedTag("");
              }}
            >
              重置筛选
            </button>
          )}
        </div>
      ) : (
        <div className="ledger-groups">
          {groups.map((group) => (
            <section key={group.year} className="ledger-year-section">
              <div className="ledger-year-sticky">
                <YearTag className="ledger-year-title">{group.year}</YearTag>
                <span className="ledger-year-count">{group.posts.length}</span>
              </div>

              <div className="ledger-stream">
                {group.posts.map((post) => {
                  const href = permalink(post);
                  const parts = post.publishedAt ? dateParts(post.publishedAt) : null;
                  const dateStr = parts ? `${parts.month}.${parts.day}` : "草稿";

                  return (
                    <article key={post.id} className="ledger-row">
                      <time
                        className="ledger-row__time"
                        dateTime={post.publishedAt ?? undefined}
                      >
                        {dateStr}
                      </time>

                      <div className="ledger-row__main">
                        <RowTag className="ledger-row__title">
                          <Link href={href}>{highlightTokens(post.title, tokens)}</Link>
                        </RowTag>
                        {ink && post.description && post.description !== post.title && (
                          <p className="ledger-row__desc">
                            {highlightTokens(post.description, tokens)}
                          </p>
                        )}
                      </div>

                      <div className="ledger-row__aside">
                        {post.tags.map((t) => (
                          <button
                            key={t}
                            type="button"
                            className={`ledger-row__tag ${selectedTag === t ? "is-active" : ""}`}
                            onClick={() => setSelectedTag(selectedTag === t ? "" : t)}
                          >
                            {ink ? t : `#${t}`}
                          </button>
                        ))}
                        {post.minutes && (
                          <span className="ledger-row__reading-time">{post.minutes} min</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
