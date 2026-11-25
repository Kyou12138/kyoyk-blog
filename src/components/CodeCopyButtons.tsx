"use client";

import { useEffect } from "react";

const LANG_MAP: Record<string, string> = {
  ts: "TypeScript",
  typescript: "TypeScript",
  tsx: "TSX",
  js: "JavaScript",
  javascript: "JavaScript",
  jsx: "JSX",
  bash: "Bash",
  sh: "Shell",
  shell: "Shell",
  zsh: "Zsh",
  cs: "C#",
  csharp: "C#",
  json: "JSON",
  html: "HTML",
  xml: "XML",
  css: "CSS",
  scss: "SCSS",
  py: "Python",
  python: "Python",
  sql: "SQL",
  md: "Markdown",
  markdown: "Markdown",
  yaml: "YAML",
  yml: "YAML",
  dockerfile: "Dockerfile",
  docker: "Docker",
  go: "Go",
  rust: "Rust",
  rs: "Rust",
  java: "Java",
  toml: "TOML",
};

const COPY_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const CHECK_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

/**
 * 为正文代码块挂载工程级题头栏、行数统计与矢量复制状态反馈。
 */
export default function CodeCopyButtons({ ink }: { ink: boolean }) {
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    for (const pre of document.querySelectorAll<HTMLPreElement>(".prose pre")) {
      if (pre.parentElement?.classList.contains("code-block")) continue;

      const rawLang = pre.getAttribute("data-lang") || "";
      const displayLang =
        LANG_MAP[rawLang] || (rawLang ? rawLang.toUpperCase() : ink ? "CODE" : "TEXT");

      const rawText = pre.querySelector("code")?.textContent ?? "";
      const lineCount = rawText ? rawText.replace(/\n$/, "").split("\n").length : 0;

      const wrapper = document.createElement("div");
      wrapper.className = "code-block";

      const header = document.createElement("div");
      header.className = "code-block__header";

      const langGroup = document.createElement("div");
      langGroup.className = "code-block__meta";

      if (ink) {
        const dots = document.createElement("span");
        dots.className = "code-block__dots";
        dots.setAttribute("aria-hidden", "true");
        dots.append(...Array.from({ length: 3 }, () => document.createElement("i")));
        langGroup.appendChild(dots);
      }

      const langSpan = document.createElement("span");
      langSpan.className = "code-block__lang";
      langSpan.textContent = displayLang;
      langGroup.appendChild(langSpan);

      if (lineCount >= 4) {
        const linesSpan = document.createElement("span");
        linesSpan.className = "code-block__lines";
        linesSpan.textContent = `${lineCount}L`;
        langGroup.appendChild(linesSpan);
      }

      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.setAttribute("aria-label", "复制代码");

      const renderBtn = (state: "idle" | "ok" | "err") => {
        if (state === "ok") {
          button.innerHTML = `${CHECK_SVG}<span>已复制</span>`;
        } else if (state === "err") {
          button.innerHTML = `<span>失败</span>`;
        } else {
          button.innerHTML = `${COPY_SVG}<span>复制</span>`;
        }
      };
      renderBtn("idle");

      let timer = 0;
      const onClick = async () => {
        window.clearTimeout(timer);
        const codeText = pre.querySelector("code")?.textContent ?? "";
        let success = false;

        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(codeText);
            success = true;
          }
        } catch {
          // 降级到 execCommand
        }

        if (!success) {
          try {
            const textarea = document.createElement("textarea");
            textarea.value = codeText;
            textarea.setAttribute("readonly", "");
            textarea.style.position = "fixed";
            textarea.style.top = "0";
            textarea.style.opacity = "0";
            document.body.appendChild(textarea);
            textarea.focus({ preventScroll: true });
            textarea.select();
            textarea.setSelectionRange(0, codeText.length);
            success = document.execCommand("copy");
            document.body.removeChild(textarea);
          } catch {
            success = false;
          }
        }

        renderBtn(success ? "ok" : "err");
        if (success) button.classList.add("is-copied");

        timer = window.setTimeout(() => {
          renderBtn("idle");
          button.classList.remove("is-copied");
        }, 1600);
      };

      button.addEventListener("click", onClick);

      header.appendChild(langGroup);
      header.appendChild(button);

      pre.replaceWith(wrapper);
      wrapper.appendChild(header);
      wrapper.appendChild(pre);

      cleanups.push(() => {
        window.clearTimeout(timer);
        button.removeEventListener("click", onClick);
        wrapper.replaceWith(pre);
      });
    }

    return () => cleanups.forEach((fn) => fn());
  }, [ink]);

  return null;
}
