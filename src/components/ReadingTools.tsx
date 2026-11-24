"use client";

import { useEffect, useState } from "react";

const RADIUS = 19;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * 阅读辅助：顶部等离子流光进度条 + 右下角环形进度回到顶部罗盘。
 * 进度条用 transform: scaleX 避免重排，圆环用 stroke-dashoffset 实时映射阅读深度。
 */
export default function ReadingTools() {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? window.scrollY / max : 0;
      setProgress(Math.min(1, Math.max(0, ratio)));
      setVisible(window.scrollY > 420);
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const scrollTop = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };

  const dashOffset = CIRCUMFERENCE * (1 - progress);

  return (
    <>
      <div className="reading-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>
      <button
        type="button"
        className={visible ? "to-top is-visible" : "to-top"}
        data-magnetic
        aria-label={`回到顶部（当前阅读进度 ${Math.round(progress * 100)}%）`}
        title={`阅读进度 ${Math.round(progress * 100)}% · 点击回到顶部`}
        tabIndex={visible ? 0 : -1}
        onClick={scrollTop}
      >
        <svg className="to-top__ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle className="to-top__track" cx="22" cy="22" r={RADIUS} />
          <circle
            className="to-top__arc"
            cx="22"
            cy="22"
            r={RADIUS}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span className="to-top__glyph" aria-hidden="true">
          ↑
        </span>
      </button>
    </>
  );
}
